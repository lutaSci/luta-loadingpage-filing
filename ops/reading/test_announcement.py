import json
import unittest
from datetime import datetime, timedelta

from announcement import ORIGIN, beijing, card
from materialize import BEIJING


def fixture():
    items, receipts = [], []
    for i in range(23):
        slot = datetime(2026, 12, 14, 22 if i % 2 == 0 else 8, tzinfo=BEIJING) + timedelta(days=(i+1)//2)
        plan = f'P{i+8:02}'
        paths = [f'/global/{loc}/sutras/book-{i}' for loc in ('zh-cn', 'zh-tw')]
        info = dict(title='测试｜' + plan, scopeLabel='选读' if i == 1 else '全文')
        items.append(dict(plan=plan, slot=slot.isoformat(), slug=f'book-{i}', baselines=dict.fromkeys(paths),
                          book=dict(version='v1', localized={'zh-cn': info})))
        receipts.append(dict(plan=plan, slot=slot.isoformat(), started=(slot+timedelta(seconds=5)).isoformat(),
                             verified=(slot+timedelta(seconds=18)).isoformat(), urls=[ORIGIN+p for p in paths],
                             version='v1', previous=i, image=i+1))
    return items, receipts


class Cards(unittest.TestCase):
    def test_all_slots(self):
        items, receipts = fixture()
        for i in range(len(items)):
            parts = card(items, receipts[:i+1], i)['body']['elements']
            header = parts[0]['content']
            self.assertIn(items[i]['plan'], header)
            for key in ['started', 'verified']:
                self.assertIn(beijing(receipts[i][key]).strftime('%Y-%m-%d %H:%M:%S'), header)
            for url in receipts[i]['urls']:
                self.assertIn(url, header)
            for element in parts[2:]:
                self.assertLessEqual(len(element['content'].splitlines()), 7)
            future = '\n'.join(m['content'] for m in parts[1:])
            self.assertNotIn('https:', future)
            for k, row in enumerate(items):
                self.assertEqual(future.count(row['plan']), int(k > i))
                if k > i:
                    t = beijing(row['slot'])
                    line = next(line for line in future.splitlines() if row['plan'] in line)
                    self.assertIn(t.strftime('%m/%d'), line)
                    self.assertIn(row['plan'], line.split('|')[2 if t.hour == 8 else 3])
            self.assertEqual('全部发布' in future, i == 22)
        self.assertIn('选读', json.dumps(card(items, receipts[:1], 0), ensure_ascii=False))

    def test_receipt_integrity(self):
        items, receipts = fixture()
        for bad in [dict(plan='wrong'), dict(version='wrong'), dict(urls=['https://example.com']),
                    dict(verified='2025-12-11T00:00:00+08:00'), dict(started='2026-12-14T21:59:59+08:00')]:
            with self.assertRaises(ValueError):
                card(items, [{**receipts[0], **bad}], 0)


class Dispatch(unittest.TestCase):
    def setUp(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.items, self.receipts = fixture()
        self.sent = []

    def run_notice(self, n, **state):
        from delivery import dispatch

        def send(payload, plan):
            self.sent.append(plan)
            return {'status': 'accepted'}

        dispatch(self.folder, self.items, dict(live=n, receipts=self.receipts[:n], **state),
                 send, lambda: datetime(2027, 1, 1, tzinfo=BEIJING))

    def test_only_after_verification(self):
        self.run_notice(0, prepared=1)
        self.run_notice(0, pending='started')
        self.assertEqual(self.sent, [])
        for count in range(1, 24):
            self.run_notice(count)
            self.run_notice(count)
        self.assertEqual(self.sent, [i['plan'] for i in self.items])

    def test_ambiguous_delivery(self):
        from delivery import dispatch
        def lost(*args):
            raise OSError('lost response')
        with self.assertRaisesRegex(RuntimeError, 'unknown'):
            dispatch(self.folder, self.items, dict(live=1, receipts=self.receipts[:1]),
                     lost, lambda: datetime(2027, 1, 1, tzinfo=BEIJING))
        self.run_notice(2)
        self.assertEqual(self.sent, ['P09'])
        self.assertEqual(json.loads((self.folder / 'P08.json').read_text())['status'], 'unknown')
