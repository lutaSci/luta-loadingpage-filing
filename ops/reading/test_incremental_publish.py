"""Unit and integration tests for OSS media externalization and incremental publishing."""
from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

import materialize
import media_oss
import incremental_publish


class _FakeHead:
    def __init__(self, size: int) -> None:
        self.content_length = size


class _FakeBucket:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, dict[str, str]]] = {}
        self.put_calls = 0

    def object_exists(self, key: str) -> bool:
        return key in self.objects

    def head_object(self, key: str) -> _FakeHead:
        return _FakeHead(len(self.objects[key][0]))

    def get_object(self, key):
        return io.BytesIO(self.objects[key][0])

    def put_object(self, key: str, data: bytes, headers: dict[str, str] | None = None) -> None:
        self.put_calls += 1
        self.objects[key] = (bytes(data), dict(headers or {}))


class _FakeResponse:
    def __init__(self, status: int, headers: dict[str, str], body: bytes = b'') -> None:
        self.status = status
        self.headers = headers
        self._buf = io.BytesIO(body)

    def read(self) -> bytes:
        return self._buf.read()

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


class MediaOssTests(unittest.TestCase):
    def test_canonical_url_and_validation(self) -> None:
        digest = hashlib.sha256(b'sample-mp3-bytes').hexdigest()
        key = media_oss.canonical_key('/reading-media/diamond-sutra.mp3', digest)
        self.assertEqual(key, f'website-reading/media/{digest}.mp3')
        url = media_oss.canonical_cdn_url('/reading-media/diamond-sutra.mp3', digest)
        self.assertEqual(url, f'https://static.lutaai.co/website-reading/media/{digest}.mp3')
        self.assertEqual(media_oss.validate_external_url(url, digest), ('media', '.mp3'))

        with self.assertRaisesRegex(ValueError, 'attachment'):
            media_oss.validate_external_url(
                f'https://luta-public.oss-cn-beijing.aliyuncs.com/website-reading/media/{digest}.mp3',
                digest,
            )
        with self.assertRaisesRegex(ValueError, 'mismatch'):
            media_oss.validate_external_url(url, '0' * 64)

    def test_idempotent_upload_and_cdn_verification(self) -> None:
        data = b'fake-mp3-content'
        digest = media_oss.sha256_bytes(data)
        key = media_oss.canonical_key('/reading-media/sample.mp3', digest)
        url = media_oss.canonical_cdn_url('/reading-media/sample.mp3', digest)
        bucket = _FakeBucket()

        first = media_oss.upload_blob(bucket, key, data, 'audio/mpeg')
        self.assertEqual(first['status'], 'uploaded')
        self.assertEqual(bucket.put_calls, 1)
        self.assertEqual(bucket.objects[key][1]['Cache-Control'], media_oss.IMMUTABLE_CACHE_CONTROL)

        second = media_oss.upload_blob(bucket, key, data, 'audio/mpeg')
        self.assertEqual(second['status'], 'exists')
        self.assertEqual(bucket.put_calls, 1)

        with self.assertRaisesRegex(ValueError, 'size mismatch'):
            media_oss.upload_blob(bucket, key, b'different-length-payload', 'audio/mpeg')

        def ok_opener(req, timeout=20):
            return _FakeResponse(
                200,
                {
                    'Content-Type': 'audio/mpeg',
                    'Accept-Ranges': 'bytes',
                    'Cache-Control': 'max-age=16070400',
                    'Content-Length': str(len(data)),
                },
                data if req.get_method() == 'GET' else b'',
            )

        res = media_oss.verify_cdn_asset(url, digest, full_download=True, opener=ok_opener)
        self.assertTrue(res['sha256_verified'])
        self.assertEqual(res['bytes'], len(data))

        def bad_disposition_opener(req, timeout=20):
            return _FakeResponse(200, {'Content-Disposition': 'attachment', 'Accept-Ranges': 'bytes'})

        with self.assertRaisesRegex(ValueError, 'attachment'):
            media_oss.verify_cdn_asset(url, digest, opener=bad_disposition_opener)

        def no_range_opener(req, timeout=20):
            return _FakeResponse(200, {'Content-Type': 'audio/mpeg'})

        with self.assertRaisesRegex(ValueError, 'Accept-Ranges'):
            media_oss.verify_cdn_asset(url, digest, opener=no_range_opener)

    def test_rewrite_edition_media_updates_all_references(self) -> None:
        mp3_sha = '1' * 64
        xml_sha = '2' * 64
        png_sha = '3' * 64
        url_map = {
            '/reading-media/test.mp3': media_oss.canonical_cdn_url('/reading-media/test.mp3', mp3_sha),
            '/reading-sources/T01.xml': media_oss.canonical_cdn_url('/reading-sources/T01.xml', xml_sha),
            '/reading-media/test-cover.png': media_oss.canonical_cdn_url('/reading-media/test-cover.png', png_sha),
        }
        summary = {
            'pageId': 'test',
            'sourceDownload': '/reading-sources/T01.xml',
            'resources': {'catalog': {'cover': '/reading-media/test-cover.png'}},
        }
        payload = {'audio': {'src': '/reading-media/test.mp3', 'sha256': mp3_sha}}
        baselines = {
            '/global/zh-tw/sutras/test': {
                'assets': {
                    '/reading-media/test.mp3': mp3_sha,
                    '/reading-sources/T01.xml': xml_sha,
                    '/reading-media/test-cover.png': png_sha,
                }
            }
        }
        s2, p2, b2 = media_oss.rewrite_edition_media(summary, payload, baselines, url_map)
        self.assertEqual(s2['sourceDownload'], url_map['/reading-sources/T01.xml'])
        self.assertEqual(s2['resources']['catalog']['cover'], url_map['/reading-media/test-cover.png'])
        self.assertEqual(p2['audio']['src'], url_map['/reading-media/test.mp3'])
        self.assertEqual(set(b2['/global/zh-tw/sutras/test']['assets'].keys()), set(url_map.values()))


class IncrementalPublishTests(unittest.TestCase):
    def test_atomic_switch_rollback_and_bounded_retention(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp) / 'content-store'
            for idx in range(1, 5):
                rev = f'rev-00{idx}'
                rdir = store / 'releases' / rev
                rdir.mkdir(parents=True)
                (rdir / 'index.html').write_text(rev, encoding='utf-8')
                os.utime(rdir, (1700000000 + idx * 10, 1700000000 + idx * 10))
                prev = incremental_publish.load_state(store).get('current')
                incremental_publish.atomic_switch_current(store, rev)
                incremental_publish.save_json_atomic(store / 'state.json', {
                    'current': rev,
                    'previous': prev,
                    'history': [],
                })

            self.assertEqual(os.readlink(store / 'current'), 'releases/rev-004')
            pruned = incremental_publish.prune_old_releases(store, keep_releases=2, protected_ids={'rev-004', 'rev-003'})
            self.assertEqual(sorted(pruned), ['rev-001', 'rev-002'])
            self.assertEqual(sorted(p.name for p in (store / 'releases').iterdir()), ['rev-003', 'rev-004'])

            rb = incremental_publish.rollback_release(store)
            self.assertEqual(rb['current'], 'rev-003')
            self.assertEqual(os.readlink(store / 'current'), 'releases/rev-003')

    def test_materialize_accepts_external_cdn_assets_without_writing_local_files(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp) / 'site'
            shutil.copytree(repo_root / 'src/site', site / 'src/site')
            (site / 'public').mkdir(parents=True)
            shutil.copy2(repo_root / 'public/sitemap.xml', site / 'public/sitemap.xml')
            (site / 'tests/fixtures').mkdir(parents=True)
            shutil.copy2(repo_root / 'tests/fixtures/reading-baselines.json', site / 'tests/fixtures/reading-baselines.json')

            bundle = Path(tmp) / 'bundle'
            bundle.mkdir()
            book_bytes = (repo_root / 'src/site/books/rebirth-dharani.json').read_bytes()
            book_sha = media_oss.sha256_bytes(book_bytes)
            (bundle / book_sha).write_bytes(book_bytes)
            mp3_sha = 'a' * 64
            ext_url = f'https://static.lutaai.co/website-reading/media/{mp3_sha}.mp3'

            item = {
                'plan': 'P08',
                'slug': 'ext-cdn-test',
                'contents': book_sha,
                'book': {'pageId': 'ext-cdn-test', 'path': '/global/zh-tw/sutras/ext-cdn-test', 'reviewStatus': 'approved'},
                'baselines': {
                    '/global/zh-tw/sutras/ext-cdn-test': {'assets': {ext_url: mp3_sha}},
                    '/global/zh-cn/sutras/ext-cdn-test': {'assets': {ext_url: mp3_sha}},
                },
            }
            materialize.materialize(site, bundle, [item])
            self.assertFalse((site / 'public/reading-media').exists())
            self.assertTrue((site / 'src/site/books/ext-cdn-test.json').is_file())


if __name__ == '__main__':
    unittest.main()
