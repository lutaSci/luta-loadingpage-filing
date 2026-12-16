import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import release


class DownloadPathSetting(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = Path(tmp.name)
        self.setting = self.site / '.posthog-download-path.local'
        shutil.copy(Path(__file__).resolve().parents[2] / 'deploy.sh', self.site)
        (self.site / 'existing').write_bytes(b'pinned')
        stub = self.site / 'docker'
        stub.write_text("""#!/bin/sh
case "$*" in
  *'--target dependencies '*'--build-arg VITE_POSTHOG_DOWNLOAD_PATH '*) echo "$VITE_POSTHOG_DOWNLOAD_PATH"; exit 42 ;;
  *) exit 43 ;;
esac
""")
        stub.chmod(0o700)

    def build(self):
        env = dict(os.environ, PATH=str(self.site) + os.pathsep + os.environ['PATH'],
                   VITE_POSTHOG_DOWNLOAD_PATH='true')
        return subprocess.run(['bash', 'deploy.sh', '--reading-build', '.', 'luta-reading:fixture'],
                              cwd=self.site, env=env, capture_output=True, text=True)

    @patch.object(release, 'FLAGS', ['existing'])
    def test_optional_setting_is_pinned_and_passed_to_reading_build(self):
        before = [release.sha(b'pinned')]
        for value in (None, b'true', b'false', b'true\n', b'false\n', None):
            if value is None:
                self.setting.unlink(missing_ok=True)
            else:
                self.setting.write_bytes(value)
            self.assertEqual(release.config(self.site), before + ([release.sha(value)] if value else []))
            result = self.build()
            self.assertEqual(result.returncode, 42, result.stderr)
            self.assertEqual(result.stdout.strip(), (value or b'false').decode().strip())

    @patch.object(release, 'FLAGS', ['existing'])
    def test_invalid_settings_stop_before_docker(self):
        for value in (b'', b'1', b'true\n\n', b'true\x00', b'true\nfalse', None):
            if value is None:
                self.setting.unlink()
                self.setting.symlink_to('missing')
            else:
                self.setting.write_bytes(value)
            with self.assertRaises(ValueError):
                release.config(self.site)
            self.assertEqual(self.build().returncode, 1)
