import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from materialize import BEIJING, schedule, verified
from release import load, save, tick


class Fake:
    def __init__(self):
        self.pin = dict(commit='base', manifest='snapshot', flags=[])
        self.live = 'previous'
        self.switches = []
        self.fail = False

    def check(self):
        return self.live

    def stage(self, n):
        return 'image' + str(n)

    def promote(self, image):
        self.live = image
        self.switches.append(image)

    def rollback(self, previous, candidate):
        assert self.live == candidate
        self.promote(previous)

    def confirm(self, count):
        if count and self.fail:
            raise RuntimeError('public smoke failed')


class GuideVerification(unittest.TestCase):
    def test_guide_needs_every_excerpt_source_and_the_share_anchor(self):
        from release import PUBLIC, verify

        path = '/global/zh-tw/sutras/example'
        lock = dict(contentKind='guide', excerptCount=2, anchor='passage-1', assets={})
        rows = [dict(baselines={path: lock})]
        excerpt = ('<article id="passage-1" class="guide-excerpt">'
                   '<a href="https://cbetaonline.dila.edu.tw/zh/T09n0262_p0024c21">CBETA</a></article>')
        start = f'<link rel="canonical" href="{PUBLIC}{path}"><main id="text"><section id="verse-source">'
        pages = {'/healthz': 'ok', '/sitemap.xml': '/sutras/' * 17 + PUBLIC + path + '</loc>',
                 '/global/zh-tw/sutras': f'<a href="{path}">', '/global/zh-tw': f'<a href="{path}">'}
        with patch('release.get', side_effect=lambda _, url: pages[url].encode()):
            pages[path] = start + excerpt + excerpt.replace('passage-1', 'passage-2')
            verify('local', rows, rows)
            for broken in (start + excerpt, pages[path].replace('passage-1', 'missing'),
                           pages[path].replace('cbetaonline.dila.edu.tw', 'invalid.example', 1)):
                pages[path] = broken
                with self.assertRaises(ValueError):
                    verify('local', rows, rows)


class Scheduled(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.file = self.root / 'state.json'
        save(self.file, dict(live='previous', receipts=[]))
        self.first = datetime(2026, 12, 14, 22, tzinfo=BEIJING)
        self.items = [dict(plan=str(i), slot=(self.first + timedelta(hours=h)).isoformat(),
                           book=dict(version='v1'), baselines={'/a': {}, '/b': {}})
                      for i, h in enumerate([0, 10, 24])]
        self.host = Fake()

    def step(self, minutes=0):
        tick(self.root, self.items, self.host, lambda: self.first + timedelta(minutes=minutes))

    def test_slots_and_no_duplicates(self):
        self.step(-76)
        self.assertNotIn('prepared', load(self.file))
        self.step(-75)
        self.step(-1)
        self.assertFalse(self.host.switches)
        for t in (0, 0, 1, 525, 600, 601, 1380, 1440, 1440, 2880):
            self.step(t)
        self.assertEqual(self.host.switches, ['image1', 'image2', 'image3'])
        self.assertEqual(len(load(self.file)['receipts']), 3)

    def test_late_cannot_catch_up(self):
        self.step(-10)
        with self.assertRaises(ValueError):
            self.step(30)
        self.assertFalse(self.host.switches)

    def test_reconcile_does_not_publish_again(self):
        self.step(-5)
        self.host.fail = True
        with self.assertRaises(RuntimeError):
            self.step()
        self.assertFalse(load(self.file)['receipts'])
        self.host.fail = False
        self.step(1)
        self.assertEqual(len(load(self.file)['receipts']), 1)
        self.assertEqual(self.host.switches, ['image1'])

    def test_resume_after_intent_before_switch(self):
        self.step(-5)
        save(self.file, {**load(self.file), 'attempts': 1, 'pending': 'interrupted'})
        self.step(1)
        self.assertEqual(self.host.switches, ['image1'])

    def test_rollback_and_hold(self):
        self.step(-15)
        self.host.fail = True
        for i in range(3):
            with self.assertRaises(RuntimeError):
                self.step(i)
        self.step(3)
        self.assertEqual(self.host.switches, ['image1', 'previous'])
        self.assertTrue((self.root / 'hold').exists())
        self.assertFalse(load(self.file)['receipts'])

    def test_hold_during_confirmation_leaves_pending_without_receipt(self):
        self.step(-15)
        self.host.confirm = lambda count: (self.root / 'hold').touch()
        with self.assertRaisesRegex(ValueError, 'hold'):
            self.step()
        self.step(1)
        self.assertEqual(self.host.switches, ['image1'])
        self.assertIn('pending', load(self.file))
        self.assertEqual(load(self.file)['receipts'], [])

    def test_manual_change_or_hold(self):
        self.step(-1)
        self.host.live = 'other'
        with self.assertRaises(ValueError):
            self.step()
        self.host.live = 'previous'
        (self.root / 'hold').touch()
        self.step()
        self.assertFalse(self.host.switches)

    def test_changed_inputs(self):
        save(self.root / 'manifest.json', {'items': []})
        with self.assertRaises(ValueError):
            schedule(self.root, 'wrong')
        with self.assertRaises(ValueError):
            verified(self.root, '../file')
        (self.root / ('a' * 64)).write_text('changed')
        with self.assertRaises(ValueError):
            verified(self.root, 'a' * 64)
