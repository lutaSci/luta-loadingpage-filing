"""The website can change between two approved readings without publishing a book."""
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import release
from delivery import dispatch
from materialize import sha
from test_announcement import fixture
from test_release import Fake


class Maintenance(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.file = self.root / 'state.json'
        self.items, receipts = fixture()
        self.receipts = receipts[:2]
        self.original = 'sha256:' + 'a' * 64
        self.updated = 'sha256:' + 'b' * 64
        self.receipts[-1]['image'] = self.original
        self.host = Fake()
        self.host.items = self.items
        self.host.live = self.original
        self.host.pin = dict(commit='c' * 40, flags=[], manifest='d' * 64)
        release.save(self.root / 'install.json', self.host.pin)
        release.save(self.file, dict(live=self.original, receipts=self.receipts))
        self.due = datetime.fromisoformat(self.items[2]['slot'])
        self.notices = []
        self.notify()
        self.assertEqual(self.notices, ['P08', 'P09'])
        self.notices.clear()

    def test_revision_pin_must_follow_the_last_maintenance(self):
        self.change(self.updated)
        self.host.pin['reading_revisions'] = 'e' * 64
        with self.assertRaisesRegex(ValueError, 'maintenance revisions changed'):
            release.tick(self.root, self.items, self.host, lambda: self.due)

    def test_missing_revision_pin_does_not_revert_the_catalogue(self):
        self.change(self.updated)
        state = release.load(self.file)
        state['maintenance'][-1]['reading_revisions'] = 'e' * 64
        release.save(self.file, state)
        with self.assertRaisesRegex(ValueError, 'maintenance revisions changed'):
            release.tick(self.root, self.items, self.host, lambda: self.due)

    def notify(self):
        def send(payload, plan):
            self.notices.append(plan)
            return {'status': 'accepted'}
        dispatch(self.root, self.items, release.load(self.file), send,
                 lambda: self.due + timedelta(days=2))

    def change(self, target, minute=-100):
        previous = self.host.live
        self.host.live = target
        with patch('release.get', return_value=b'same catalogue'):
            release.record_maintenance(self.root, self.host, previous, target, sha(b'same catalogue'),
                                       lambda: self.due + timedelta(minutes=minute))

    def tick(self, minutes):
        release.tick(self.root, self.items, self.host, lambda: self.due + timedelta(minutes=minutes))

    def test_replacement_and_following_releases(self):
        self.change(self.updated)
        self.notify()
        self.assertEqual(self.notices, [])
        for minute in [-75, 0, 525, 600]:
            self.tick(minute)
            self.notify()
            self.notify()
        state = release.load(self.file)
        self.assertEqual(state['receipts'][:2], self.receipts)
        self.assertEqual(state['receipts'][2]['previous'], self.updated)
        self.assertEqual(self.notices, ['P10', 'P11'])

    def test_same_catalogue_rollback_and_no_replay(self):
        self.change(self.updated)
        self.change(self.original, -90)
        self.assertEqual(len(release.load(self.file)['maintenance']), 2)
        self.notify()
        self.tick(-75)
        self.tick(0)
        self.notify()
        self.notify()
        self.assertEqual(self.notices, ['P10'])

    def test_unverified_replacement_never_becomes_a_receipt(self):
        self.host.live = self.updated
        before = self.file.read_bytes()
        with patch('release.get', side_effect=[b'catalogue', b'missing book']):
            with self.assertRaises(ValueError):
                release.record_maintenance(self.root, self.host, self.original, self.updated,
                                           sha(b'catalogue'), lambda: self.due)
        self.assertEqual(self.file.read_bytes(), before)
        with self.assertRaises(ValueError):
            self.tick(-75)

    def test_tampered_or_unrecorded_updates_block_both_consumers(self):
        self.change(self.updated)
        state = release.load(self.file)
        entry = state['maintenance'][0]
        for bad in [[], [entry, entry], [{**entry, 'previous': 'other'}],
                    [{**entry, 'after': 'P10'}], [{**entry, 'verified': self.items[0]['slot']}]]:
            release.save(self.file, {**state, 'maintenance': bad})
            with self.assertRaises(ValueError):
                self.tick(-75)
            with self.assertRaises(ValueError):
                self.notify()
        self.assertFalse(self.host.switches or self.notices)

    def test_no_promotion_of_old_or_replaced_preparation(self):
        self.tick(-75)
        staged = release.load(self.file)
        with self.assertRaises(ValueError):
            self.change(self.updated)
        self.host.live = self.original
        self.assertEqual(release.load(self.file), staged)
        for bad in [dict(prepared='stale'), dict(prepared_for=None)]:
            release.save(self.file, {**staged, **bad})
            with self.assertRaises(ValueError):
                self.tick(0)
        release.save(self.file, staged)
        self.host.pin['commit'] = 'e' * 40
        with self.assertRaises(ValueError):
            self.tick(0)
        self.assertFalse(self.host.switches)

    def test_failed_next_reading_returns_to_verified_replacement(self):
        self.change(self.updated)
        self.tick(-75)
        self.host.fail = True
        for minute in range(3):
            with self.assertRaises(RuntimeError):
                self.tick(minute)
        self.assertTrue((self.root / 'hold').exists())
        self.assertEqual(self.host.live, self.updated)
        self.assertEqual(release.load(self.file)['receipts'], self.receipts)
        self.notify()
        self.assertFalse(self.notices)


    def test_invalid_metadata_cannot_bridge_two_readings(self):
        self.change(self.updated)
        state = release.load(self.file)
        for key in ('commit', 'image', 'sitemap', 'manifest'):
            with self.subTest(key=key):
                change = {**state['maintenance'][0], key: 'malformed'}
                release.save(self.file, {**state, 'maintenance': [change]})
                with self.assertRaises(ValueError):
                    self.notify()
                with self.assertRaises(ValueError):
                    self.tick(-75)

    def test_interrupted_maintenance_preserves_last_good_record(self):
        before = self.file.read_bytes()
        self.host.live = self.updated
        for flag in ['hold', 'failure.json']:
            (self.root / flag).touch()
            with self.assertRaises(ValueError):
                release.record_maintenance(self.root, self.host, self.original, self.updated, sha(b'x'))
            (self.root / flag).unlink()
        with patch('release.get', return_value=b'x'), patch.object(
                self.host, 'check', side_effect=[self.updated, self.original]):
            with self.assertRaises(ValueError):
                release.record_maintenance(self.root, self.host, self.original, self.updated, sha(b'x'))
        self.assertEqual(self.file.read_bytes(), before)

    def test_next_release_uses_new_base_and_configuration(self):
        self.change(self.updated)
        self.host.pin['commit'] = 'e' * 40
        with self.assertRaises(ValueError):
            self.tick(-75)
        self.host.pin['commit'] = 'c' * 40
        self.tick(-75)
        self.host.pin['flags'] = ['changed']
        with self.assertRaises(ValueError):
            self.tick(0)
        self.assertFalse(self.host.switches)

    def test_rollback_after_next_publication_preserves_notification_history(self):
        self.change(self.updated)
        self.host.stage = lambda n: 'sha256:' + 'e' * 64
        self.tick(-75)
        self.tick(0)
        self.notify()
        receipts = release.load(self.file)['receipts']
        self.change('sha256:' + 'f' * 64, 5)
        self.notify()
        self.assertEqual(release.load(self.file)['receipts'], receipts)
        self.tick(525)
        self.tick(600)
        self.notify()
        self.assertEqual(self.notices, ['P10', 'P11'])
