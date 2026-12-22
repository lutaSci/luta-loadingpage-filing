import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import observe as o

START = 500000
VERSION = 'a' * 12
VISIT = b'GET 200 body text openai_search aaaaaaaaaaaa\n'
PROBE = b'GET 200 body text probe aaaaaaaaaaaa\n'
DIGEST = hashlib.sha256(b'test').hexdigest()


class Observation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        # Incomplete hours are intentional in the synthetic fault cases.
        stderr = patch.object(o.sys, 'stderr', new=io.StringIO())
        stderr.start()
        self.addCleanup(stderr.stop)
        disk = patch.object(o.shutil, 'disk_usage', side_effect=lambda path: SimpleNamespace(
            total=64*1024**2, free=40*1024**2 if path == self.root else 4*1024**3))
        disk.start()
        self.addCleanup(disk.stop)
        o.setup(self.root, START, None)
        self.raw = self.root / 'inbox/open'
        self.first = self.raw / o.name(START)
        self.report = self.root / 'hours' / o.name(START)

    def test_fixed_window(self):
        self.assertEqual(len(list(self.raw.iterdir())), 672)
        self.assertTrue((self.raw / o.name(START + 671)).exists())
        self.assertFalse((self.raw / o.name(START + 672)).exists())
        with self.assertRaises(FileExistsError):
            o.setup(self.root, START + 1, None)

    def test_experiment(self):
        def local():
            with current.open('ab') as out:
                out.write(PROBE)
            return DIGEST
        for i in range(672):
            h = START + i
            current = self.raw / o.name(h)
            current.write_bytes(VISIT)
            for slot in range(12):
                o.check(self.root, h, slot, local)
            o.rollup(self.root, h, h + 1)
        self.assertIn('672/672', o.report(self.root, START, START+672))
        self.assertIn('openai_search | 672', o.report(self.root, START, START+672))
        self.assertTrue(self.first.exists())
        # No more requests after the exclusive cutoff, including on restarts.
        def never():
            self.fail('probe beyond cutoff')
        at = lambda elapsed: o.tick(self.root, (START + elapsed)*3600, never)
        at(672)
        final = (self.root / 'report.md').read_text()
        self.assertIn('672/672', final)
        self.assertFalse(self.first.exists())
        self.assertEqual(len(list(self.raw.iterdir())), o.DETAIL)
        at(672)
        at(o.SUMMARY)
        self.assertEqual(len(list(self.raw.iterdir())), 0)
        self.assertTrue(self.report.exists())
        (self.root / 'report.md').write_text('incomplete')
        with self.assertRaisesRegex(ValueError, 'report changed'):
            at(o.SUMMARY + 1)
        self.assertTrue(self.report.exists())
        (self.root / 'report.md').write_text(final)
        at(o.SUMMARY + 1)
        self.assertFalse(self.report.exists())
        self.assertEqual(len(list(self.report.parent.iterdir())), 671)
        at(o.SUMMARY + 672)
        self.assertFalse((self.root / 'start').exists())
        self.assertEqual((self.root / 'report.md').read_text(), final)
        for folder in [self.raw, self.report.parent, self.root / 'checks', self.root / 'seals']:
            self.assertEqual(list(folder.iterdir()), [])

    def test_stop_under_low_disk(self):
        with patch.object(o, 'MIN_FREE', 10**18):
            with self.assertRaisesRegex(ValueError, 'capacity'):
                o.tick(self.root, START*3600)
        self.assertFalse(self.raw.exists())

    def test_7_day_boundary_and_delayed_catchup(self):
        self.first.write_bytes(VISIT)
        with patch.object(o, 'HOURS', 1):
            o.tick(self.root, (START+168)*3600)
            self.assertTrue(self.first.exists())
            o.tick(self.root, (START+169)*3600)
            self.assertFalse(self.first.exists())
            self.assertTrue(self.report.exists())
            self.assertIn('0/1', (self.root / 'report.md').read_text())

    def test_coverage_is_not_traffic(self):
        row = o.rollup(self.root, START, START+1)
        self.assertFalse(row['complete'])
        self.assertIn('0/2', o.report(self.root, START, START+2))
        self.assertIn(o.name(START+1), o.report(self.root, START, START+2))

    def test_classification_and_replacement(self):
        data = VISIT + PROBE + b''.join([
            VISIT.replace(b'GET', b'HEAD'), VISIT.replace(b'200', b'304'),
            VISIT.replace(b'200', b'500'), VISIT.replace(b'body', b'empty'),
            VISIT.replace(b'text', b'other'), VISIT.replace(b'openai_search', b'test'),
            VISIT.replace(b'openai_search', b'audit'), VISIT.replace(b'aaaaaaaaaaaa', b'bbbbbbbbbbbb')
        ])
        self.first.write_bytes(data)
        marker = self.root / 'checks' / o.name(START)
        marker.write_text(json.dumps({'0': [VERSION, DIGEST]}))
        for _ in range(2):
            row = o.rollup(self.root, START, START+1)
            self.assertEqual(sum(row['counts'].values()), 10)
            self.assertFalse(row['complete'])
            result = o.report(self.root, START, START+1)
            self.assertIn('openai_search | 1\n', result)
            self.assertIn('GET | 500 | openai_search | 1', result)

    def test_current_file_and_late_change(self):
        with self.assertRaises(ValueError):
            o.rollup(self.root, START, START)
        o.rollup(self.root, START, START+1)
        self.first.write_bytes(VISIT)
        with self.assertRaisesRegex(ValueError, 'sealed hour changed'):
            o.rollup(self.root, START, START+2)
        self.assertEqual(self.first.read_bytes(), VISIT)

    def test_failed_batch_has_no_deletions(self):
        other = self.raw / 'unrelated'
        other.write_text('keep')
        self.first.write_bytes(VISIT)
        second = self.raw / o.name(START+1)
        second.write_bytes(b'unexpected field\n')
        with self.assertRaisesRegex(ValueError, 'malformed'):
            o.tick(self.root, (START+672)*3600)
        self.assertTrue(self.first.exists())
        self.assertTrue(second.exists())
        self.assertFalse((self.root / 'report.md').exists())
        self.assertEqual(other.read_text(), 'keep')

    def test_interrupted_and_corrupt_summary(self):
        self.first.write_bytes(VISIT)
        with patch.object(o.os, 'replace', side_effect=OSError('interrupted')):
            with self.assertRaises(OSError):
                o.tick(self.root, (START+672)*3600)
        self.assertFalse(self.report.exists())
        self.report.write_text('{}')
        with self.assertRaisesRegex(ValueError, 'changed'):
            o.tick(self.root, (START+672)*3600)
        self.assertEqual(self.first.read_bytes(), VISIT)

    def test_no_write_and_no_probe_receipt(self):
        self.first.write_bytes(PROBE)
        with patch.object(o.time, 'sleep'):
            with self.assertRaisesRegex(ValueError, 'not captured'):
                o.check(self.root, START, 1, lambda: DIGEST)
        self.assertEqual(list((self.root / 'checks').iterdir()), [])
        with patch.object(o.os, 'replace', side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                o.rollup(self.root, START, START+2)
        self.assertTrue(self.first.exists())

    @patch.object(o, 'MAX_BYTES', len(VISIT))
    def test_capacity_pauses_then_recovers_only_after_verified_expiry(self):
        self.first.write_bytes(VISIT * 2)  # a burst can exceed the threshold between ticks
        paused = self.raw.parent / 'capacity-paused'
        for offset in (0, o.DETAIL):
            with self.assertRaisesRegex(ValueError, 'capacity'):
                o.tick(self.root, (START+offset)*3600, lambda: self.fail('paused probe'))
            self.assertFalse(self.raw.exists())
            self.assertEqual((paused / self.first.name).read_bytes(), VISIT * 2)
        self.assertEqual(o.verified(self.root, START)['sha256'], hashlib.sha256(VISIT*2).hexdigest())
        h = START + o.DETAIL + 1
        def resume():
            (self.raw / o.name(h)).write_bytes(PROBE)
            return DIGEST
        o.tick(self.root, h*3600, lambda: self.fail('paused probe'))
        o.tick(self.root, h*3600+300, resume)
        self.assertTrue(self.raw.is_dir())
        self.assertFalse(self.first.exists())
        self.assertTrue((self.raw / o.name(START+1)).exists())
        self.assertEqual(o.read(self.root / 'checks' / o.name(h)), {'1': [VERSION, DIGEST]})
        self.assertEqual((self.root / 'start').read_text(), str(START))

    def test_capacity_pause_through_cutoff_and_cleanup(self):
        self.first.write_bytes(VISIT)
        paused = self.raw.parent / 'capacity-paused'
        with patch.object(o, 'capacity_ok', return_value=False):
            with self.assertRaisesRegex(ValueError, 'capacity'):
                o.tick(self.root, START*3600)
            never = lambda: self.fail('probe outside window')
            o.tick(self.root, (START+672)*3600, never)
            final = (self.root / 'report.md').read_bytes()
            self.assertIn(b'0/672', final)
            self.assertEqual(len(list(paused.iterdir())), o.DETAIL)
            o.tick(self.root, (START+672+o.SUMMARY)*3600, never)
        self.assertTrue((self.root / 'finished').exists())
        self.assertEqual((self.root / 'report.md').read_bytes(), final)
        self.assertFalse(self.raw.exists())
        self.assertEqual(list(paused.iterdir()), [])

    def test_paused_corruption_blocks_entire_expiry(self):
        self.first.write_bytes(VISIT)
        (self.raw / o.name(START+1)).write_bytes(b'corrupt\n')
        with patch.object(o, 'capacity_ok', return_value=False), self.assertRaisesRegex(ValueError, 'malformed'):
            o.tick(self.root, (START+170)*3600)
        paused = self.raw.parent / 'capacity-paused'
        self.assertEqual((paused / self.first.name).read_bytes(), VISIT)

    def test_no_automatic_restart_or_deletion_for_manual_or_ambiguous_pause(self):
        manual = self.raw.parent / 'paused'
        self.raw.rename(manual)
        with self.assertRaisesRegex(ValueError, 'paused'):
            o.tick(self.root, (START+672)*3600)
        self.assertTrue((manual / self.first.name).is_file())
        manual.rename(self.raw)
        auto = self.raw.parent / 'capacity-paused'
        auto.mkdir()
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+672)*3600)
        auto.rmdir()
        auto.symlink_to(self.raw)
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+672)*3600)
        self.assertTrue(self.first.exists())
        self.assertFalse((self.root / 'report.md').exists())

    def test_unrelated_symlink_is_not_followed(self):
        outside = self.root / 'outside'
        outside.write_bytes(VISIT)
        self.first.unlink()
        self.first.symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'symlink'):
            o.tick(self.root, (START+672)*3600)
        self.assertEqual(outside.read_bytes(), VISIT)

    def test_gap_after_restart(self):
        # Idle for one hour, then a healthy probe. Do not backfill missed checks.
        current = self.raw / o.name(START+1)
        def local():
            current.write_bytes(PROBE)
            return DIGEST
        for _ in range(2):
            o.tick(self.root, (START+1)*3600+300, local)
        self.assertEqual(o.read(self.root / 'checks' / current.name), {'1': [VERSION, DIGEST]})
        self.assertIn('0/1', o.report(self.root, START, START+1))

    def test_probe_failure_while_recording(self):
        def timeout():
            raise TimeoutError
        with self.assertRaises(TimeoutError):
            o.tick(self.root, START*3600, timeout)
        self.assertEqual(list((self.root / 'checks').iterdir()), [])
        self.assertTrue(self.first.exists())

    def test_bad_probe(self):
        with patch.object(o.http.client, 'HTTPConnection') as mock:
            response = mock.return_value.getresponse.return_value
            response.status = 200
            response.headers.get_content_type.return_value = 'text/html'
            with self.assertRaises(ValueError):
                o.probe()
            mock.return_value.close.assert_called_once()

    @patch.object(o, 'HOURS', 3)
    def test_no_reseal_after_partial_expiry(self):
        for h in (3, o.SUMMARY+1):
            o.tick(self.root, (START+h)*3600)
        result = self.root / 'report.md'
        final = result.read_bytes()
        (self.root / 'report.sha256').unlink()
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+o.SUMMARY+2)*3600)
        self.assertEqual(result.read_bytes(), final)
        self.assertTrue((self.report.parent / o.name(START+1)).exists())
        result.unlink()
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+o.SUMMARY+2)*3600)
        self.assertFalse(result.exists())

    @patch.object(o, 'HOURS', 2)
    def test_expiry_protects_replacements_and_other_hours(self):
        o.tick(self.root, (START+200)*3600)
        second = self.report.parent / o.name(START+1)
        saved = second.read_bytes()
        for path in (second, self.root / 'checks' / second.name):
            path.write_text('foreign')
            with self.assertRaises(ValueError):
                o.tick(self.root, (START+o.SUMMARY+2)*3600)
            self.assertEqual(path.read_text(), 'foreign')
            self.assertTrue(self.report.exists())
            second.write_bytes(saved)

    @patch.object(o, 'HOURS', 171)
    def test_changed_summary_after_detail_expiry(self):
        self.first.write_bytes(VISIT)
        with patch.object(o, 'check'):
            o.tick(self.root, (START+169)*3600)
        self.assertFalse(self.first.exists())
        row = o.read(self.report)
        row['counts'][VISIT.decode().strip()] = 999
        self.report.write_text(json.dumps(row))
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+171)*3600)
        self.assertFalse((self.root / 'report.md').exists())
        self.assertTrue((self.raw / o.name(START+1)).exists())

    @patch.object(o, 'HOURS', 3)
    def test_isolate_bad_hour_and_probe(self):
        self.first.write_bytes(b'bad')
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+3)*3600)
        self.assertTrue((self.report.parent / o.name(START+1)).exists())
        self.first.write_bytes(VISIT)
        def timeout():
            raise TimeoutError
        with self.assertRaises(TimeoutError):
            o.tick(self.root, (START+2)*3600, timeout)
        self.assertTrue(self.report.exists())
        self.assertFalse((self.root / 'report.md').exists())

    def test_preexisting_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            prior = Path(tmp) / 'report.md'
            prior.write_text('unrelated')
            with self.assertRaises(FileExistsError):
                o.setup(Path(tmp), START, None)
            self.assertEqual(prior.read_text(), 'unrelated')

    def test_disk_limits(self):
        mib = 1024**2
        device = SimpleNamespace(total=64*mib, free=40*mib)
        large = SimpleNamespace(total=100*1024*mib, free=5*1024*mib)
        spaces = {'/': large, '/var/lib/luta-reading': large, str(self.root): device}
        with patch.object(o.shutil, 'disk_usage', side_effect=lambda p: spaces[str(p)]):
            self.assertTrue(o.capacity_ok(self.root, arming=True))
            device.total += 1
            self.assertFalse(o.capacity_ok(self.root, arming=True))
            device.total -= 1
            device.free = 4*mib
            self.assertFalse(o.capacity_ok(self.root))
            device.free = 40*mib
            spaces['/var/lib/luta-reading'] = SimpleNamespace(free=2*1024*mib)
            self.assertFalse(o.capacity_ok(self.root))

    @patch.object(o, 'HOURS', 2)
    def test_recheck_recent_detail_before_final_report(self):
        self.first.write_bytes(VISIT)
        o.rollup(self.root, START, START+1)
        self.first.write_bytes(VISIT*2)
        with self.assertRaisesRegex(ValueError, 'changed'):
            o.tick(self.root, (START+2)*3600)
        self.assertFalse((self.root / 'report.md').exists())
        self.assertEqual(self.first.read_bytes(), VISIT*2)

    @patch.object(o, 'HOURS', 2)
    def test_cleanup_rejects_hardlinked_detail(self):
        self.first.write_bytes(VISIT)
        outside = self.root / 'outside'
        o.os.link(self.first, outside)
        with self.assertRaises(ValueError):
            o.tick(self.root, (START+200)*3600)
        self.assertTrue(self.first.exists())
        self.assertEqual(outside.read_bytes(), VISIT)

    @patch.object(o, 'HOURS', 2)
    def test_expired_interruption_preserves_report(self):
        o.tick(self.root, (START+2)*3600)
        final = (self.root / 'report.md').read_bytes()
        o.tick(self.root, (START+200)*3600)
        self.report.unlink()
        with self.assertRaisesRegex(ValueError, 'orphan'):
            o.tick(self.root, (START+o.SUMMARY+2)*3600)
        self.assertEqual((self.root / 'report.md').read_bytes(), final)
        self.assertTrue((self.report.parent / o.name(START+1)).exists())

    @patch.object(o, 'HOURS', 3)
    def test_replacement_without_mount_then_recovery(self):
        # The page still responds during the missing hour, but nothing is logged.
        def fetch():
            if offset != 1:
                with (self.raw / o.name(START+offset)).open('ab') as stream:
                    stream.write(PROBE)
            return DIGEST

        for offset in range(3):
            now = (START+offset)*3600
            if offset == 1:
                with patch.object(o.time, 'sleep'), self.assertRaisesRegex(ValueError, 'not captured'):
                    o.tick(self.root, now, fetch)
                continue
            o.tick(self.root, now, fetch)
            for slot in range(1, 12):
                o.check(self.root, START+offset, slot, fetch)

        self.assertEqual((self.root / 'start').read_text(), str(START))
        o.tick(self.root, (START+3)*3600)
        text = (self.root / 'report.md').read_text()
        self.assertIn('2/3', text)
        self.assertIn('Gaps: ' + o.name(START+1) + '\n', text)
        self.assertIn('GET | 200 | probe | 24', text)
        o.tick(self.root, (START+3+o.SUMMARY)*3600)
        self.assertEqual((self.root / 'report.md').read_text(), text)
        self.assertTrue((self.root / 'finished').exists())
