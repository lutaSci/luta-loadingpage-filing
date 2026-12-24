"""Exercise an extension only in disposable directories, with no external calls."""
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import Mock, patch

import content_handoff
import release
import test_batches


class ContentExtension(unittest.TestCase):
    def setUp(self):
        self.fx = f = test_batches.Batches()
        self.addCleanup(f.doCleanups)
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        # Keep the sibling content store private to this test.
        private = tempfile.TemporaryDirectory(dir=temp.name)
        with patch.object(test_batches.tempfile, 'TemporaryDirectory', return_value=private):
            f.setUp()
        self.marker = f.root.parent / 'luta-web-content' / 'scheduled'
        self.marker.parent.mkdir()
        self.marker.write_text('1' * 64 + '\n')
        f.host.pin.update(shell='s', content='1' * 64)
        release.save(f.install, f.host.pin)
        f.batch['items'] = [f.book(n, f.next + timedelta(hours=n-31)) for n in range(31, 46)]
        _, self.new = f.prepare(f.batch)
        self.expected = dict(parent=f.pin, manifest=self.new, commit=f.host.pin['commit'],
                             shell='s', revisions=None, content='2' * 64, priorContent='1' * 64,
                             first=31, last=45)
        self.host = Mock(plan=dict(scope='scheduled-content-v1', programs={}), automatic_media=False)
        self.host.version.return_value = self.host.check.return_value = f.host.live

    def run_extension(self, activate=True):
        f = self.fx
        with patch('release.scheduled_host', return_value=self.host):
            return content_handoff.extend(f.root, f.notices, f.pin, self.new, expected=self.expected,
                                          activate=activate, clock=lambda: f.next - timedelta(minutes=1))

    def test_preview_then_activate(self):
        self.assertEqual(self.run_extension(False), ('P31', 'P45'))
        self.assertEqual(release.load(self.fx.install), self.fx.host.pin)
        self.assertEqual(self.marker.read_text().strip(), '1' * 64)
        self.run_extension()
        new = release.load(self.fx.install)
        self.assertEqual((new['manifest'], new['content']), (self.new, '2' * 64))
        self.assertEqual(self.marker.read_text().strip(), new['content'])

    def test_abort_prior_content_or_notice_mismatch(self):
        self.expected['priorContent'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'prior installation'):
            self.run_extension()
        self.expected['priorContent'] = '1' * 64
        (self.fx.notices / 'P30.json').unlink()
        with self.assertRaisesRegex(ValueError, 'missing prior notice'):
            self.run_extension()
        self.assertEqual(release.load(self.fx.install), self.fx.host.pin)

    def test_failed_readback_holds_and_restores(self):
        self.host.confirm.side_effect = [None, ValueError('readback')]
        with self.assertRaisesRegex(ValueError, 'readback'):
            self.run_extension()
        self.assertTrue((self.fx.root / 'hold').exists())
        self.assertTrue((self.fx.root / 'extension-intent.json').exists())
        self.assertEqual(release.load(self.fx.install), self.fx.host.pin)
        self.assertEqual(self.marker.read_text().strip(), '1' * 64)
