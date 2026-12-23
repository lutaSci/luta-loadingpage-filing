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
    def test_guide_in_schedule_card_and_history(self):
        items, receipts = fixture()
        book = items[1]['book']
        book['contentKind'] = 'guide'
        del book['localized']['zh-cn']['scopeLabel']
        for index in (0, 1, 2):
            parts = card(items, receipts[:index+1], index)['body']['elements']
            self.assertIn('《测试｜P09》', parts[{0: 5, 1: 0, 2: 2}[index]]['content'])
            if index == 1:
                for label in ('专题导览', '简体导览', '繁体导览'):
                    self.assertIn(label, parts[0]['content'])
                self.assertNotIn('原文', parts[0]['content'])

    def test_selection_title_keeps_a_single_suffix(self):
        items, receipts = fixture()
        items[1]['book']['localized']['zh-cn']['title'] = '示例｜前二门选读'
        text = card(items, receipts[:2], 1)['body']['elements'][0]['content']
        self.assertIn('《示例｜前二门选读》', text)
        self.assertNotIn('》选读', text)

    def test_all_slots(self):
        items, receipts = fixture()
        for i in range(len(items)):
            parts = card(items, receipts[:i+1], i)['body']['elements']
            header = parts[0]['content']
            self.assertIn(items[i]['plan'], header)
            self.assertIn(beijing(receipts[i]['started']).strftime('%Y 年 %m 月 %d 日'), header)
            for key in ['started', 'verified']:
                self.assertIn(beijing(receipts[i][key]).strftime('%H:%M:%S'), header)
            for url in receipts[i]['urls']:
                self.assertIn(url, header)
            self.assertEqual([m['tag'] for m in parts[:5]], ['markdown', 'hr', 'markdown', 'hr', 'markdown'])
            progress = parts[2]['content']
            self.assertIn(f'已发布 {i+8} / 30 篇', progress)
            self.assertIn(f'待发布 {22-i} 篇', progress)
            self.assertIn(ORIGIN + '/global/zh-cn/sutras)', progress)
            self.assertNotIn(items[i]['plan'], progress)
            for previous in items[max(0, i-2):i]:
                self.assertIn(previous['plan'], progress)
            future = '\n'.join(m['content'] for m in parts[4:])
            self.assertEqual(future.count('| 日期 | 08:00 | 22:00 |'), int(i < 22))
            self.assertEqual(len(parts), 6 if i < 22 else 5)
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

    def test_delayed_notice_uses_current_totals(self):
        items, receipts = fixture()
        parts = card(items, receipts[:2], 0)['body']['elements']
        self.assertIn('已发布 9 / 30 篇', parts[2]['content'])
        self.assertIn('《佛说阿弥陀经》', parts[2]['content'])
        self.assertNotIn('P09', parts[5]['content'])
        self.assertIn('| 12/15 | — | 《测试｜P10》 |', parts[5]['content'])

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

    def test_wait_from_verification_then_recheck(self):
        from unittest.mock import Mock, patch
        from delivery import process
        from release import save
        root = self.folder / 'release'
        root.mkdir()
        save(root / 'install.json', {'manifest': 'test'})
        save(root / 'state.json', dict(live=1, receipts=self.receipts[:1]))
        send = Mock(return_value={'status': 'accepted'})
        stamp = beijing(self.receipts[0]['verified'])
        with patch('delivery.schedule', return_value=self.items), patch('delivery.os.umask'), \
                patch('delivery.now', return_value=stamp + timedelta(seconds=10)) as clock, \
                patch('delivery.time.sleep') as sleep:
            sleep.side_effect = lambda seconds: (root / 'hold').touch()
            process(self.folder, send, root)
            sleep.assert_called_once_with(140)
            send.assert_not_called()
            self.assertFalse((self.folder / 'P08.json').exists())
            (root / 'hold').unlink()
            clock.return_value = stamp + timedelta(seconds=160)
            process(self.folder, send, root)
            process(self.folder, send, root)
            sleep.assert_called_once()
            send.assert_called_once()

    def test_delay_then_deliver_once(self):
        from unittest.mock import Mock, patch
        from delivery import process
        from release import save
        root = self.folder / 'release'
        root.mkdir()
        save(root / 'install.json', {'manifest': 'test'})
        save(root / 'state.json', dict(live=1, receipts=self.receipts[:1]))
        stamp = beijing(self.receipts[0]['verified'])
        send = Mock(return_value={'status': 'accepted'})
        with patch('delivery.schedule', return_value=self.items), patch('delivery.os.umask'), \
                patch('delivery.now', return_value=stamp) as clock, \
                patch('delivery.time.sleep') as sleep:
            def advance(seconds):
                send.assert_not_called()
                self.assertFalse((self.folder / 'P08.json').exists())
                clock.return_value += timedelta(seconds=seconds)
            sleep.side_effect = advance
            process(self.folder, send, root)
            process(self.folder, send, root)
            sleep.assert_called_once_with(150)
            send.assert_called_once()
