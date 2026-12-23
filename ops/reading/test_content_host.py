import io
import tempfile
import unittest
from pathlib import Path

from materialize import sha
from incremental_publish import store_lock
import media_oss


class ContentTests(unittest.TestCase):
    def test_scheduled_content_rejects_manual_publish(self):
        with tempfile.TemporaryDirectory() as temp:
            store = Path(temp)
            (store / 'scheduled').touch()
            with self.assertRaisesRegex(ValueError, 'scheduled'):
                with store_lock(store):
                    pass

    def test_equal_length_conflict_is_not_reuse(self):
        class Bucket:
            def object_exists(self, key):
                return True

            def head_object(self, key):
                return type('Head', (), {'content_length': 4})

            def get_object(self, key):
                return io.BytesIO(b'nope')

        key = media_oss.canonical_key('/reading-media/test.mp3', sha(b'data'))
        with self.assertRaisesRegex(ValueError, 'content mismatch'):
            media_oss.upload_blob(Bucket(), key, b'data', 'audio/mpeg')

    def test_range_cannot_be_faked_by_advertising_bytes(self):
        data = b'abcdefgh'
        url = media_oss.canonical_cdn_url('/reading-media/test.mp3', sha(data))
        def opener(req, timeout):
            response = io.BytesIO(data)
            response.status = 200
            response.headers = {'Accept-Ranges': 'bytes', 'Content-Type': 'audio/mpeg'}
            return response
        with self.assertRaisesRegex(ValueError, 'partial'):
            media_oss.verify_playable(url, sha(data), opener=opener)

    def test_source_integrity_and_prefix_identity(self):
        from content_host import tree_hash
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / 'book.json').write_bytes(b'approved')
            expected = tree_hash(root)
            (root / 'book.json').write_bytes(b'different')
            self.assertNotEqual(tree_hash(root), expected)
            (root / 'alias').symlink_to('book.json')
            with self.assertRaises(ValueError):
                tree_hash(root)

    def test_old_image_and_incremental_are_mutually_exclusive(self):
        import release
        with self.assertRaisesRegex(ValueError, 'mixed'):
            release.scheduled_host(None, None, {'content': 'x', 'archive': {}}, [])

    def test_shell_and_legacy_switch_are_distinct(self):
        from unittest.mock import patch
        import release
        target = 'sha256:'+'2'*64
        with tempfile.TemporaryDirectory() as temp, patch.object(release, 'run', return_value=target), \
             patch.object(release, 'image', return_value=target), patch.object(release, 'observation_mount', return_value=None):
            root = Path(temp)
            release.switch(root, root, target, content_store=True)
            app = release.load(root/'image.json')['services']['app']
            self.assertFalse(app['volumes'][0]['bind']['create_host_path'])
            self.assertTrue(app['volumes'][0]['read_only'])
            release.switch(root, root, target, rollback=True)
            self.assertNotIn('volumes', release.load(root/'image.json')['services']['app'])

    def test_refuse_unbound_upgrade(self):
        from content_host import require_content_upgrade
        with self.assertRaisesRegex(ValueError, 'unbound'):
            require_content_upgrade({'content': 'a'*64}, {})

    def test_service_umask_does_not_hide_published_books(self):
        import os
        from unittest.mock import patch
        from content_host import tree_hash, materialize_tree
        with tempfile.TemporaryDirectory() as temp, patch('content_host.verify_staged_release'):
            root = Path(temp).resolve()
            src = root / 'private'
            src.mkdir(mode=0o700)
            (src/'index.html').write_bytes(b'reading')
            store = root / 'store'
            store.mkdir()
            mask = os.umask(0o077)
            try:
                version = materialize_tree(src, store, tree_hash(src), 1)
            finally:
                os.umask(mask)
            self.assertTrue((version.parent.stat().st_mode & 0o001))
            self.assertTrue((version.stat().st_mode & 0o001))
            self.assertTrue(((version/'index.html').stat().st_mode & 0o004))
            self.assertFalse(src.stat().st_mode & 0o007)

    def test_notice_requires_exact_content_receipt(self):
        from content_host import ContentHost
        host = object.__new__(ContentHost)
        host.start = 1
        host.pin = {'shell': 'sha256:' + 'a'*64, 'content': 'b'*64}
        host.entries = [{'digest': 'c'*64}, {'digest': 'd'*64}]
        host.items = [{}, {}]
        row = dict(shell=host.pin['shell'], content='d'*64,
                   contentPlan=host.pin['content'], image=host.version(2))
        host.verify_receipts([{}, row])
        for key in row:
            with self.assertRaisesRegex(ValueError, 'receipt binding'):
                host.verify_receipts([{}, dict(row, **{key: 'moved'})])

    def test_extension_never_silently_defaults_to_image_builds(self):
        import release
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'old'
            for pin in ({}, {'archive': 'old'}):
                with self.assertRaisesRegex(ValueError, 'content plan'):
                    release.scheduled_host(root, root, pin, [{'_batch': 'new'}])
            self.assertIsInstance(release.scheduled_host(root, root, {}, [{'_batch': None}]), release.Host)
