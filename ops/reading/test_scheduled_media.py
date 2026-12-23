"""No credentials, public HTTP or real cloud writes."""
import io
import json
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace as Obj
from unittest.mock import patch

import release
import media_oss
from materialize import BEIJING, sha


class MediaTests(unittest.TestCase):
    def test_unbound_writer_cannot_ride_an_approved_content_switch(self):
        from content_host import require_content_upgrade
        pin = dict(shell='sha256:' + '1'*64, content='2'*64)
        with self.assertRaisesRegex(ValueError, 'unbound'):
            require_content_upgrade(dict(pin, mediaPermit='3'*64), pin)

    def test_wrong_range_bytes_rejected_even_with_real_206(self):
        data = b'abcdefgh'
        url = media_oss.canonical_cdn_url('/reading-media/a.mp3', sha(data))
        def opener(req, timeout):
            part = bool(req.get_header('Range'))
            r = io.BytesIO(b'xxxx' if part else data)
            r.status = 206 if part else 200
            r.headers = {'Accept-Ranges':'bytes', 'Content-Range':'bytes 4-7/8'}
            return r
        with self.assertRaisesRegex(ValueError, 'partial'):
            media_oss.verify_playable(url, sha(data), opener=opener)


class Bucket:
    bucket_name = 'luta-public'

    def __init__(self):
        self.body = None
        self.puts = 0
        self.version = 'first'
        self.deleted = False
        self.history = False
        self.lost_reply = False
        self.missing = False

    def get_bucket_versioning(self):
        return Obj(status='Enabled')

    def list_object_versions(self, prefix, max_keys):
        items = [] if self.body is None else [Obj(key=prefix, is_latest=True, versionid=self.version)]
        return Obj(is_truncated=False, delete_marker=self.deleted, versions=items * (2 if self.history else 1))

    def put_object(self, key, body, headers):
        assert self.body is None and headers['x-oss-forbid-overwrite'] == 'true'
        assert key == 'website-reading/media/' + sha(body) + '.mp3'
        self.puts += 1
        if not self.missing:
            self.body = body
        if self.lost_reply:
            raise TimeoutError('redact this')
        return Obj(versionid=self.version)

    def get_object(self, key):
        return Obj(versionid=self.version, read=lambda: self.body)


class SupplyTests(unittest.TestCase):
    def setUp(self):
        import scheduled_media as media
        self.media = media
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.due = datetime(2026, 12, 28, 8, tzinfo=BEIJING)
        self.at = self.due
        self.data = b'abcdefgh'
        self.digest = sha(self.data)
        self.local = '/reading-media/file.mp3'
        self.url = media_oss.canonical_cdn_url(self.local, self.digest)
        self.entry = dict(plan='P35', slot=self.due.isoformat(), newMedia={self.url:self.digest})
        self.root = root
        self.pin = dict(content='a'*64, parent='b'*64, manifest='c'*64)
        self.host = Obj(root=root, pin=self.pin, entry=lambda _: self.entry,
                        version=lambda _: 'previous', check=lambda:'previous')
        self.source = root / ('approved-' + self.pin['manifest'])
        self.source.mkdir()
        (self.source / self.digest).write_bytes(self.data)
        self.permits = root/'media-permits'
        self.permits.mkdir(mode=0o700)
        evidence = b'offline exclusive writer fixture'
        (self.permits/sha(evidence)).write_bytes(evidence)
        self.grant = dict(status='approved', scope='oss-versioned-v1', role='test',
                          content=self.pin['content'], bucket=media.BUCKET, prefix='website-reading/',
                          issued=(self.at-timedelta(minutes=1)).isoformat(),
                          expires=(self.at+timedelta(hours=1)).isoformat(),
                          exclusiveWriterEvidence=sha(evidence))
        self.install()
        self.bucket = Bucket()
        self.open = self.enterContext(patch.object(media, 'open_bucket', return_value=self.bucket))
        self.probe = self.enterContext(patch.object(media, 'verify_playable', side_effect=self.playable))

    def install(self):
        data = json.dumps(self.grant).encode()
        self.pin['mediaPermit'] = sha(data)
        file = self.permits/sha(data)
        file.write_bytes(data)
        file.chmod(0o600)
        release.save(self.root/'install.json', self.pin)

    def playable(self, url, digest):
        self.assertEqual((url, digest), (self.url, self.digest))
        self.assertEqual(self.bucket.body, self.data)
        return dict(cache_control='public, max-age=31536000, immutable', content_type='audio/mpeg',
                    bytes=len(self.data), range=206)

    def supply(self):
        return self.media.ensure_media(self.host, 1, lambda:self.at)

    def test_before_due_after_cutoff_and_held_never_contacts_cloud(self):
        for offset in (-1, 1800):
            self.at = self.due+timedelta(seconds=offset)
            with self.assertRaises(ValueError):
                self.supply()
        self.at = self.due
        (self.root/'hold').touch()
        with self.assertRaises(ValueError):
            self.supply()
        self.open.assert_not_called()

    def test_expired_or_wrong_writer_permit(self):
        for key, value in [('content', 'bad'), ('role','a/b'), ('scope','other'), ('bucket','other'),
                           ('expires',self.at.isoformat()), ('exclusiveWriterEvidence','0'*64)]:
            original = self.grant[key]
            self.grant[key] = value
            self.install()
            with self.assertRaises(ValueError):
                self.supply()
            self.grant[key] = original
        self.open.assert_not_called()

    def test_wrong_local_file_cannot_become_public(self):
        (self.source/self.digest).write_bytes(b'drift')
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        self.open.assert_not_called()

    def test_new_once_then_reuse_and_receipt(self):
        self.supply()
        receipt = self.supply()
        journal = next(self.root.glob('media-*.json'))
        self.assertEqual(receipt, dict(plan='P35', digest=sha(journal.read_bytes())))
        self.assertEqual(self.bucket.puts, 1)
        self.assertEqual(self.probe.call_count, 2)

    def test_reuses_exact_version(self):
        self.bucket.body = self.data
        self.supply()
        self.assertEqual(self.bucket.puts, 0)

    def test_unconfirmed_put_is_never_repeated(self):
        self.bucket.lost_reply = self.bucket.missing = True
        with self.assertRaisesRegex(RuntimeError, 'pending verification') as result:
            self.supply()
        self.assertNotIn('redact', str(result.exception))
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        self.assertEqual(self.bucket.puts, 1)

    def test_lost_reply_reconciles_without_second_put(self):
        self.bucket.lost_reply = True
        with self.assertRaisesRegex(RuntimeError, 'pending verification'):
            self.supply()
        self.supply()
        self.assertEqual(self.bucket.puts, 1)

    def test_conflict_remains_blocked_after_remote_changes(self):
        self.bucket.body = b'xxxxxxx!'
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        self.bucket.body = None
        with self.assertRaisesRegex(ValueError, 'reconciliation'):
            self.supply()
        self.assertEqual(self.bucket.puts, 0)

    def test_delete_marker_cannot_be_resurrected(self):
        self.bucket.deleted = True
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        self.assertEqual(self.bucket.puts, 0)

    def test_multiple_versions_cannot_be_reused(self):
        self.bucket.body = self.data
        self.bucket.history = True
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        self.probe.assert_not_called()

    def test_version_moving_during_cdn_probe_blocks_switch(self):
        def race(*args):
            self.bucket.version = 'other'
            return self.playable(*args)
        self.probe.side_effect = race
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()

    def test_no_blind_write_if_a_competing_writer_appeared(self):
        with patch.object(self.media, 'remote_version', side_effect=[None, 'other']):
            with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
                self.supply()
        self.assertEqual(self.bucket.puts, 0)

    def test_cdn_delay_retry_budget_is_bounded(self):
        self.probe.side_effect = TimeoutError()
        for _ in range(self.media.MAX_CHECKS-1):
            with self.assertRaisesRegex(RuntimeError, 'pending verification'):
                self.supply()
        with self.assertRaisesRegex(RuntimeError, 'reconciliation'):
            self.supply()
        with self.assertRaisesRegex(ValueError, 'reconciliation'):
            self.supply()
        self.assertEqual(self.bucket.puts, 1)

    def test_late_or_misplaced_asset(self):
        baseline = dict(assets={self.local:self.digest})
        self.host.entries = [dict(newMedia={}), self.entry]
        self.host.items = [dict(baselines={'first':baseline})]
        self.host.start = 0
        self.media.validate_inventory(self.host)
        self.entry['newMedia'].clear()
        with self.assertRaisesRegex(ValueError, 'first-use'):
            self.media.validate_inventory(self.host)

    def test_changed_page_rejected_before_cloud_access(self):
        from content_host import ContentHost
        self.entry['digest'] = 'a'*64
        self.host.automatic_media = True
        self.host.store = self.root
        with self.assertRaisesRegex(ValueError, 'missing release tree'):
            ContentHost.prepare_media(self.host, 1, lambda: self.at)
        self.open.assert_not_called()

    def test_media_retry_is_separate_and_proof_follows_receipt(self):
        state = self.root/'state.json'
        release.save(state, dict(live='previous', receipts=[]))
        self.pin.update(shell='shell')
        release.save(self.root/'install.json', self.pin)
        self.entry.update(digest='d'*64, book=dict(version='v1'), baselines={})
        self.host.verify_receipts = lambda receipts: None
        self.host.stage = lambda _: 'next'
        self.host.prepare_media = lambda count, clock: self.media.ensure_media(self.host, count, clock)
        self.host.promote = lambda target: setattr(self.host, 'check', lambda: target)
        self.host.confirm = self.host.retain = lambda *args: None

        def step():
            release.tick(self.root, [self.entry], self.host, lambda: self.at)

        self.at -= timedelta(minutes=1)
        step()
        step()
        self.open.assert_not_called()
        self.at = self.due
        self.bucket.lost_reply = True
        with self.assertRaisesRegex(RuntimeError, 'pending verification'):
            step()
        self.assertFalse({'attempts', 'pending'} & release.load(state).keys())
        self.assertEqual(self.host.check(), 'previous')
        self.at += timedelta(minutes=1)
        step()
        step()
        self.assertEqual(self.bucket.puts, 1)
        receipt, = release.load(state)['receipts']
        self.media.verify_proof(self.host, 1, receipt['media'])
        self.media.journal(self.host, self.entry).write_text('{}')
        with self.assertRaisesRegex(ValueError, 'invalid media proof'):
            self.media.verify_proof(self.host, 1, receipt['media'])
