"""Exercise switch with a simulated Docker daemon. No host mounts or network."""
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import release


class OptionalObservation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.temp = Path(tmp.name)
        self.logs = self.temp / 'observer'
        self.site = Path(__file__).resolve().parents[2]
        self.target = 'sha256:' + 'a'*64
        self.probes = []
        self.switches = []
        self.error = None
        self.probe_error = None
        for mock in (patch.object(release, 'OBSERVATION', self.logs, create=True),
                     patch.object(release, 'run', self.run_docker)):
            mock.start()
            self.addCleanup(mock.stop)

    def arm(self):
        for folder in (self.logs, self.logs / 'inbox', self.logs / 'inbox/open'):
            folder.mkdir(mode=0o750)
        (self.logs / 'start').write_text(str(int(time.time()) // 3600))
        (self.logs / 'start').chmod(0o600)

    def run_docker(self, *cmd, **kwargs):
        self.assertEqual(cmd[0], 'docker')
        if cmd[1] == 'run':
            self.probes.append(cmd)
            if self.probe_error:
                raise self.probe_error
        elif cmd[1] == 'compose':
            app = release.load(self.temp / 'image.json')['services']['app']
            self.switches.append(app)
            self.assertIn('--no-build', cmd)
            self.assertIn('never', cmd)
            if self.error and len(self.switches) == 1:
                raise self.error
        elif cmd[1] != 'tag':
            self.assertIn(cmd[1], ('image', 'inspect'))
            return self.target

    def promote(self):
        release.switch(self.site, self.temp, self.target)

    def test_base_has_no_mount(self):
        self.assertNotIn('luta-llms', (self.site / 'docker-compose.yml').read_text())
        self.promote()
        self.assertFalse(self.probes)
        self.assertFalse(self.logs.exists())
        self.assertNotIn('volumes', self.switches[0])

    def test_prearmed_and_active(self):
        self.arm()
        for offset in (1, 0, -671):
            (self.logs / 'start').write_text(str(int(time.time()) // 3600 + offset))
            self.promote()
            probe = self.probes[-1]
            self.assertIn('--network=none', probe)
            self.assertIn('--pull=never', probe)
            self.assertIn(self.target, probe)
            self.assertIn('nginx', probe)
            volume, = self.switches[-1]['volumes']
            self.assertEqual(volume['source'], str(self.logs / 'inbox'))
            self.assertEqual(volume['target'], '/var/log/luta-llms')
            self.assertFalse(volume['bind']['create_host_path'])

    def test_expired_paused_corrupt_and_symlink(self):
        self.arm()
        start = self.logs / 'start'
        start.write_text(str(int(time.time()) // 3600 - 672))
        self.promote()
        start.write_bytes(b'\xff')
        self.promote()
        start.write_text(str(int(time.time()) // 3600))
        folder = self.logs / 'inbox/open'
        folder.rename(self.logs / 'inbox/paused')
        self.promote()
        folder.symlink_to(self.temp)
        self.promote()
        self.assertFalse(self.probes)
        self.assertEqual(len(self.switches), 4)
        self.assertTrue(all('volumes' not in row for row in self.switches))

    def test_failed_preflight_never_replaces_with_bad_mount(self):
        self.arm()
        for problem in (subprocess.TimeoutExpired('probe', 8), subprocess.CalledProcessError(125, 'probe')):
            self.probe_error = problem
            self.promote()
        self.assertEqual(len(self.probes), 2)
        self.assertEqual(len(self.switches), 2)
        self.assertTrue(all('volumes' not in row for row in self.switches))

    def test_late_mount_failure_retries_same_image_once_and_restores(self):
        self.arm()
        self.error = subprocess.CalledProcessError(1, 'compose',
            output='failed to mount /var/log/luta-llms: not a directory')
        self.promote()
        self.promote()
        self.assertEqual([bool(v.get('volumes')) for v in self.switches], [True, False, True])
        self.assertEqual(len({v['image'] for v in self.switches}), 1)

    def test_real_compose_failures_are_not_retried(self):
        self.arm()
        for error in (subprocess.TimeoutExpired('compose', 120),
                      subprocess.CalledProcessError(1, 'compose', output='container unhealthy'),
                      subprocess.CalledProcessError(1, 'compose', output='error mounting /other')):
            self.error = error
            self.switches.clear()
            with self.assertRaises(type(error)):
                self.promote()
            self.assertEqual(len(self.switches), 1)

    def test_unrelated_mount_or_warning_must_not_hide_a_real_failure(self):
        self.arm()
        for message in ('error mounting /var/log/luta-llms-backup: not a directory',
                        'warning about mount /var/log/luta-llms\ncontainer unhealthy'):
            with self.subTest(message=message):
                self.switches.clear()
                self.error = subprocess.CalledProcessError(1, 'compose', output=message)
                with self.assertRaises(subprocess.CalledProcessError):
                    self.promote()
                self.assertEqual(len(self.switches), 1)

    def test_hold_appearing_in_preflight_stops_the_switch(self):
        self.arm()
        def run(*args, **kwargs):
            if args[1] == 'run':
                (self.temp / 'hold').touch()
            return self.run_docker(*args, **kwargs)
        with patch.object(release, 'run', run), self.assertRaises(ValueError):
            self.promote()
        self.assertFalse(self.switches)

    def test_failed_fallback_is_not_repeated(self):
        self.arm()
        self.error = subprocess.CalledProcessError(1, 'compose',
            output='bind source path does not exist: ' + str(self.logs / 'inbox'))
        def run(*args, **kwargs):
            result = self.run_docker(*args, **kwargs)
            if args[1] == 'compose':
                raise subprocess.CalledProcessError(1, 'compose', output='unhealthy')
            return result
        with patch.object(release, 'run', run), self.assertRaises(subprocess.CalledProcessError):
            self.promote()
        self.assertEqual(len(self.switches), 2)
        self.assertNotIn('volumes', self.switches[-1])

    def test_untrusted_inbox_does_not_reach_docker(self):
        self.arm()
        (self.logs / 'inbox').chmod(0o777)
        self.promote()
        self.assertFalse(self.probes)
        self.assertNotIn('volumes', self.switches[-1])

    def test_hold_during_tag_blocks_first_compose(self):
        def run(*args, **kwargs):
            if args[1] == 'tag':
                (self.temp / 'hold').touch()
            return self.run_docker(*args, **kwargs)
        with patch.object(release, 'run', run), self.assertRaisesRegex(ValueError, 'hold'):
            self.promote()
        self.assertFalse(self.switches)

    def test_hold_on_bind_error_never_retries_the_new_catalogue(self):
        self.arm()
        for state in ('healthy', 'stopped', 'absent', 'candidate', 'unrelated', 'inspect-error'):
            with self.subTest(state=state):
                self.held_switch(state)

    def held_switch(self, state):
        previous = 'sha256:' + 'b'*64
        live = previous
        hold = self.temp / 'hold'
        hold.unlink(missing_ok=True)
        ledger = self.temp / 'state.json'
        release.save(ledger, dict(live=previous, receipts=[]))
        now = release.now()
        rows = [dict(plan='P', slot=now.isoformat(), book={'version': 'fixture'}, baselines={})]
        host = release.Host(self.site, self.temp, {}, rows)
        host.stage = lambda count: self.target
        host.check = lambda: live
        confirmed = []
        host.confirm = confirmed.append
        self.switches.clear()

        def run(*cmd, **kwargs):
            nonlocal live
            if cmd[1] == 'image':
                return cmd[-1]
            if cmd[1] == 'ps':
                if state == 'inspect-error':
                    raise subprocess.CalledProcessError(1, 'ps')
                return '' if state == 'absent' else 'applanding'
            if cmd[1] == 'inspect':
                if cmd[3] == '{{.Image}}':
                    return live
                return 'false unhealthy' if state == 'stopped' else 'true healthy'
            result = self.run_docker(*cmd, **kwargs)
            if cmd[1] == 'compose':
                if len(self.switches) == 1:
                    hold.touch()
                    live = {'candidate': self.target, 'unrelated': 'other', 'absent': None}.get(state, previous)
                    raise subprocess.CalledProcessError(1, 'compose', output='mount /var/log/luta-llms: invalid')
                live = 'sha256:' + self.switches[-1]['image'].split('release-')[1]
            return result

        with patch.object(release, 'run', run):
            release.tick(self.temp, rows, host, lambda: now)
            with self.assertRaises((ValueError, subprocess.CalledProcessError)):
                release.tick(self.temp, rows, host, lambda: now)
            release.tick(self.temp, rows, host, lambda: now)
        self.assertTrue(hold.exists())
        self.assertIn('pending', release.load(ledger))
        self.assertEqual(release.load(ledger)['receipts'], [])
        expected = [self.target] + ([previous] if state in ('stopped', 'absent', 'candidate') else [])
        self.assertEqual([a['image'] for a in self.switches],
                         ['luta-reading:release-' + v[7:] for v in expected])
        self.assertEqual(confirmed, [] if state in ('unrelated', 'inspect-error') else [0])

    def test_explicit_rollback_can_retry_the_previous_image_under_hold(self):
        self.arm()
        (self.temp / 'hold').touch()
        self.error = subprocess.CalledProcessError(1, 'compose', output='mount /var/log/luta-llms: invalid')
        release.switch(self.site, self.temp, self.target, rollback=True)
        self.assertEqual([bool(v.get('volumes')) for v in self.switches], [True, False])
        self.assertEqual(len({v['image'] for v in self.switches}), 1)

    def test_auto_paused_inbox_can_be_mounted_without_reopening(self):
        self.arm()
        inbox = self.logs / 'inbox'
        (inbox / 'open').rename(inbox / 'capacity-paused')
        self.promote()
        self.assertIn('/capacity-paused/', self.probes[-1][-1])
        self.assertEqual(self.switches[-1]['volumes'][0]['source'], str(inbox))
        self.assertFalse((inbox / 'open').exists())
        (inbox / 'open').mkdir()
        self.promote()
        self.assertNotIn('volumes', self.switches[-1])
        (inbox / 'open').rmdir()
        (inbox / 'paused').mkdir()
        self.promote()
        self.assertNotIn('volumes', self.switches[-1])
