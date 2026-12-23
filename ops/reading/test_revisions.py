"""Revision checks use a synthetic two-language book, never an actual reading queue."""
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from materialize import sha
from revisions import apply_revision, revision_set


class Revisions(unittest.TestCase):
    def store(self, data):
        raw = json.dumps(data).encode()
        (self.folder / sha(raw)).write_bytes(raw)
        return sha(raw)

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        self.data = {'questions': ['old'], 'localized': {'zh-cn': {'questions': ['old']}}, 'audio': 'same'}
        self.original = json.dumps(self.data).encode()
        self.row = dict(plan='P08', slug='example', _manifest='1'*64, contents=sha(self.original),
                        book={'seo': {}, 'localized': {'zh-cn': {'seo': {}}}},
                        baselines={lang: dict(editionSha256='2'*64, assets={'voice': 'unchanged'})
                                   for lang in ('tw', 'cn')})
        self.data['questions'] = ['new']
        self.change = dict(slug='example', prior=sha(self.original), contents=self.store(self.data),
                           editions={k: dict(prior='2'*64, edition='3'*64, preview='4'*64, snapshot='5'*64)
                                     for k in self.row['baselines']})
        self.record = dict(commit='a'*40, source='1'*64, status='approved', changes={'P08': self.change})

    def revisions(self, record):
        pin = dict(commit='a'*40, reading_revisions=self.store(record))
        return revision_set(self.folder, pin, [self.row])

    def test_scope_and_approval(self):
        self.assertEqual(revision_set(self.folder, {}, [self.row]), {})
        for field, value in [('status', 'pending_review'), ('source', '0'*64),
                             ('commit', 'b'*40), ('changes', {'P09': self.change})]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.revisions({**self.record, field: value})

    def test_preserves_original(self):
        old = deepcopy(self.row)
        update = self.revisions(self.record)['P08']
        current, data = apply_revision(self.row, self.original, self.folder, update)
        self.assertEqual(self.row, old)
        self.assertEqual(json.loads(data), self.data)
        for base in current['baselines'].values():
            self.assertEqual(base['editionSha256'], '3'*64)
            self.assertEqual(base['assets'], {'voice': 'unchanged'})

    def test_wrong_original_missing_script_and_audio_are_blocked(self):
        for update in [dict(self.change, prior='0'*64), dict(self.change, editions={}),
                       dict(self.change, contents=self.store(dict(self.data, audio='different')))]:
            with self.assertRaises(ValueError):
                apply_revision(self.row, self.original, self.folder, update)

    def test_missing_or_changed_file_is_blocked(self):
        path = self.folder / self.change['contents']
        path.write_bytes(b'bad')
        with self.assertRaises(ValueError):
            apply_revision(self.row, self.original, self.folder, self.change)
        path.unlink()
        with self.assertRaises(ValueError):
            apply_revision(self.row, self.original, self.folder, self.change)
