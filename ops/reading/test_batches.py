"""No host calls, real messages or shipping data. Exercise two handovers and restarts."""

import copy
import fcntl
import json
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import delivery
import release
from announcement import card, receipt_digest
from materialize import BEIJING, schedule, sha
from test_announcement import fixture
from test_release import Fake


def snapshot(directory, value):
    data = json.dumps(value).encode()
    folder = directory / ('approved-' + sha(data) if 'previous' in value else 'approved')
    folder.mkdir(exist_ok=True)
    (folder / 'manifest.json').write_bytes(data)
    return folder, sha(data)


class Batches(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.notices = self.root / 'notifications'
        self.notices.mkdir()
        self.items, self.receipts = fixture()
        for i, row in enumerate(self.items):
            row['book'].update(pageId=row['slug'], reviewStatus='approved', path=list(row['baselines'])[1])
            row['baselines'] = {url: {'assets': {}} for url in row['baselines']}
            row['contents'] = sha(b'book')
            self.receipts[i].update(image='sha256:' + f'{i + 1:064x}', previous='sha256:' + f'{i:064x}')
            self.receipts[i]['urls'].sort()
        self.old, self.pin = snapshot(self.root, {'items': self.items})
        (self.old / sha(b'book')).write_bytes(b'book')
        self.host = Fake()
        self.host.live = self.receipts[-1]['image']
        self.host.stage = lambda count: 'sha256:' + f'{count:064x}'
        self.host.pin = {'manifest': self.pin, 'commit': 'c' * 40, 'flags': []}
        self.host.items = schedule(self.old, self.pin)
        self.install = self.root / 'install.json'
        release.save(self.install, self.host.pin)
        self.state = self.root / 'state.json'
        release.save(self.state, {'live': self.host.live, 'receipts': self.receipts})
        for r in self.receipts:
            release.save(
                self.notices / (r['plan'] + '.json'),
                {'plan': r['plan'], 'verified': r['verified'], 'version': r['version'], 'status': 'accepted'},
            )
        self.next = datetime(2027, 1, 4, 9, 15, tzinfo=BEIJING)
        self.batch = {
            'schema': 2,
            'batch': 'spring',
            'previous': self.pin,
            'items': [self.book(31, self.next), self.book(32, self.next + timedelta(hours=4))],
        }

    def book(self, n, due):
        row = copy.deepcopy(self.items[-1])
        slug = 'new-' + str(n)
        row.update(
            plan=f'P{n}',
            slug=slug,
            slot=due.isoformat(),
            baselines={p.replace('book-22', slug): b for p, b in row['baselines'].items()},
        )
        row['book'].update(pageId=slug, path=list(row['baselines'])[1])
        row['book']['localized']['zh-cn']['title'] = '测试｜P' + str(n)
        return row

    def prepare(self, batch):
        directory, pin = snapshot(self.root, batch)
        for blob in self.old.iterdir():
            name = self.host.pin['manifest'] if blob.name == 'manifest.json' else blob.name
            (directory / name).write_bytes(blob.read_bytes())
        return directory, pin

    def extend(self, batch, activate=True):
        import handoff

        directory, pin = self.prepare(batch)
        with patch('handoff.Host', return_value=self.host):
            handoff.extend(
                self.root,
                self.notices,
                self.host.pin['manifest'],
                pin,
                activate,
                lambda: datetime.fromisoformat(batch['items'][0]['slot']) - timedelta(hours=2),
            )
        if activate:
            self.old = directory
            self.host.pin = release.load(self.install)
            self.host.items = schedule(directory, pin)

    def tick(self, due):
        for minute in (-75, 0, 1):
            release.tick(
                self.root, self.host.items, self.host, lambda minute=minute: due + timedelta(minutes=minute)
            )

    def test_isolated_schedule_and_tamper(self):
        directory, pin = self.prepare(self.batch)
        self.assertEqual(len(schedule(directory, pin)), 25)
        (directory / self.pin).write_bytes(b'changed')
        with self.assertRaises(ValueError):
            schedule(directory, pin)

    def test_reject_reordered_duplicate_unapproved_and_ambiguous_times(self):
        first, second = self.batch['items']
        for change in [
            {'plan': 'P33'},
            {'slug': first['slug']},
            {'slot': first['slot']},
            {'slot': self.next.replace(tzinfo=None).isoformat()},
            {'slot': (self.next + timedelta(minutes=5)).isoformat()},
            {'slot': self.items[-1]['slot']},
            {'book': {**second['book'], 'reviewStatus': 'draft'}},
        ]:
            with self.subTest(change=list(change)), self.assertRaises(ValueError):
                schedule(*self.prepare({**self.batch, 'items': [first, {**second, **change}]}))
        with self.assertRaises(ValueError):
            schedule(*self.prepare({**self.batch, 'items': []}))

    def test_no_activation_with_outstanding_or_diverged_records(self):
        before = self.install.read_bytes()
        saved = release.load(self.state)
        for change in [
            {'pending': 'before'},
            {'prepared': 'x'},
            {'receipts': self.receipts[:-1]},
            {'live': 'other'},
            {'receipts': [{**self.receipts[0], 'version': 'wrong'}] + self.receipts[1:]},
        ]:
            release.save(self.state, {**saved, **change})
            with self.assertRaises(ValueError):
                self.extend(self.batch)
        release.save(self.state, saved)
        for path in [self.root / 'hold', self.root / 'failure.json', self.notices / 'hold']:
            path.touch()
            with self.assertRaises(ValueError):
                self.extend(self.batch)
            path.unlink()
        notice = self.notices / 'P30.json'
        for status in ('unknown', 'sending', 'rejected'):
            release.save(notice, {**release.load(notice), 'status': status})
            with self.assertRaises(ValueError):
                self.extend(self.batch)
        self.assertEqual(before, self.install.read_bytes())
        self.assertFalse(self.host.switches)

    def test_two_batches_no_replay_and_prior_maintenance(self):
        fresh = 'sha256:' + 'd' * 64
        self.host.live = fresh
        with patch('release.get', return_value=b'site'):
            release.record_maintenance(
                self.root,
                self.host,
                self.receipts[-1]['image'],
                fresh,
                sha(b'site'),
                lambda: self.next - timedelta(days=1),
            )
        old_receipts = self.state.read_bytes()
        self.extend(self.batch, False)
        self.assertEqual(release.load(self.install), self.host.pin)
        self.extend(self.batch)
        self.assertEqual(old_receipts, self.state.read_bytes())
        self.tick(self.next)
        state = release.load(self.state)
        self.assertEqual(state['receipts'][-1]['previous'], fresh)
        self.assertEqual(state['receipts'][:-1], self.receipts)
        parts = card(self.host.items, state['receipts'], 23, state['maintenance'])['body']['elements']
        self.assertIn('已发布 1 / 2 篇', parts[2]['content'])
        self.assertIn('13:15', parts[-1]['content'])
        self.assertIn('P32', parts[-1]['content'])
        self.assertNotIn('P31', parts[-1]['content'])
        sent = []

        def send(payload, plan):
            sent.append(plan)
            return {'status': 'accepted'}

        def notify():
            with (
                patch('delivery.now', return_value=self.next + timedelta(days=4)),
                patch('delivery.os.umask'),
            ):
                for _ in range(2):
                    delivery.process(self.notices, send, self.root)

        notify()
        self.tick(self.next + timedelta(hours=4))
        notify()
        due = self.next + timedelta(days=2)
        replace = 'sha256:' + 'e' * 64
        previous = self.host.live
        self.host.live = replace
        with patch('release.get', return_value=b'after'):
            release.record_maintenance(
                self.root, self.host, previous, replace, sha(b'after'), lambda: due - timedelta(days=1)
            )
        self.extend(
            {
                'schema': 2,
                'batch': 'summer',
                'previous': self.host.pin['manifest'],
                'items': [self.book(33, due)],
            }
        )
        self.tick(due)
        notify()
        self.assertEqual(sent, ['P31', 'P32', 'P33'])
        self.assertEqual(len(self.host.switches), 3)
        self.assertEqual(release.load(self.state)['receipts'][-1]['previous'], replace)

    def test_preflight_rejects_writers_missing_evidence_and_oversized_card(self):
        before = self.install.read_bytes()
        for path in [self.root / 'release.lock', self.notices / 'notify.lock']:
            with path.open('a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                with self.assertRaises(BlockingIOError):
                    self.extend(self.batch)
        with self.assertRaises(ValueError):
            self.extend({**self.batch, 'previous': '0' * 64})
        oversized = copy.deepcopy(self.batch)
        oversized['items'][1]['book']['localized']['zh-cn']['title'] = '字' * 8000
        with self.assertRaises(ValueError):
            self.extend(oversized)
        collision = self.notices / 'P31.json'
        collision.touch()
        with self.assertRaises(ValueError):
            self.extend(self.batch)
        collision.unlink()
        (self.notices / 'P22.json').unlink()
        with self.assertRaises(ValueError):
            self.extend(self.batch)
        self.assertEqual(before, self.install.read_bytes())
        self.assertFalse(self.host.switches)

    def test_timer_stops_at_new_end_and_archived_notices_never_replay(self):
        self.extend({**self.batch, 'items': self.batch['items'][:1]})
        (self.notices / 'P08.json').unlink()
        self.tick(self.next)
        sent = []
        delivery.dispatch(
            self.notices,
            self.host.items,
            release.load(self.state),
            lambda body, plan: sent.append(plan) or {'status': 'accepted'},
            lambda: self.next + timedelta(hours=1),
        )
        self.assertEqual(sent, ['P31'])
        with patch('release.ROOT', self.root), patch('release.os.umask'), patch('release.run') as command:
            release.main()
            command.assert_called_once_with('systemctl', 'disable', '--now', 'luta-reading.timer')
        self.assertEqual(len(self.host.switches), 1)

    def test_tampered_history_and_missed_slot_never_promote(self):
        self.extend(self.batch)
        saved = release.load(self.state)
        for receipts in [self.receipts[:-1], [{**self.receipts[0], 'slot': 'wrong'}] + self.receipts[1:]]:
            release.save(self.state, {'live': self.host.live, 'receipts': receipts})
            with self.assertRaises(ValueError):
                self.tick(self.next)
        release.save(self.state, saved)
        with self.assertRaisesRegex(ValueError, 'missed slot'):
            release.tick(self.root, self.host.items, self.host, lambda: self.next + timedelta(minutes=30))
        self.assertFalse(self.host.switches)

    def test_late_receipt_and_rollback(self):
        late = self.receipts[7]
        late.update(started=self.receipts[8]['slot'], verified=self.receipts[8]['slot'])
        release.save(self.state, {'live': self.host.live, 'receipts': self.receipts})
        notice = self.notices / 'P15.json'
        release.save(notice, {**release.load(notice), 'verified': late['verified']})
        with self.assertRaises(ValueError):
            self.extend(self.batch)
        release.save(self.root / 'recovery-receipts.json', {'P15': receipt_digest(late)})
        self.extend(self.batch)
        previous = self.host.live
        release.tick(self.root, self.host.items, self.host, lambda: self.next - timedelta(minutes=30))

        def confirm(n):
            if n == 24:
                raise RuntimeError('unhealthy')

        self.host.confirm = confirm
        for _ in range(3):
            with self.assertRaises(RuntimeError):
                release.tick(self.root, self.host.items, self.host, lambda: self.next)
        self.assertEqual(self.host.live, previous)
        self.assertTrue((self.root / 'hold').exists())
        self.assertEqual(release.load(self.state)['receipts'], self.receipts)
