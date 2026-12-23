"""Private, hash-pinned question corrections applied only to an isolated rebuild."""
from copy import deepcopy
import json
import re

from materialize import require, verified


def revision_set(directory, pin, rows):
    if 'reading_revisions' not in pin:
        return {}
    require(directory.is_dir() and not directory.is_symlink(), 'missing revision directory')
    record = json.loads(verified(directory, pin['reading_revisions']))
    require(record['status'] == 'approved' and record['commit'] == pin['commit']
            and record['source'] == rows[0]['_manifest'], 'revisions not approved for this base')
    require(isinstance(record['changes'], dict) and record['changes'], 'empty revisions')
    require(set(record['changes']) <= {r['plan'] for r in rows if r['_manifest'] == record['source']},
            'revision outside original prefix')
    return record['changes']


def apply_revision(row, original, directory, change):
    """A changed slug, original input, non-question field or material must stop the build."""
    require(row['slug'] == change['slug'] and row['contents'] == change['prior']
            and change['contents'] != change['prior'], 'stale revision')
    require(set(change) - {'titles'} == {'slug', 'contents', 'prior', 'editions'}, 'invalid fields')
    revised = verified(directory, change['contents'])
    a, b = json.loads(original), json.loads(revised)
    for obj in (a, b):
        for data in (obj, obj['localized']['zh-cn']):
            require(isinstance(data.pop('questions'), list), 'invalid questions')
    require(a == b, 'revision affects non-question data')
    item = deepcopy(row)
    book = item['book']
    if 'titles' in change:
        titles = change['titles']
        require(set(titles) == {'zh-tw', 'zh-cn'}, 'incomplete titles')
        for locale, target in [('zh-tw', book), ('zh-cn', book['localized']['zh-cn'])]:
            title = titles[locale]
            require(isinstance(title, str) and title.strip(), 'invalid search title')
            target['seo']['title'] = title
    require(set(change['editions']) == set(item['baselines']), 'missing reviewed edition')
    for url, base in item['baselines'].items():
        proof = change['editions'][url]
        require(base['editionSha256'] == proof['prior']
                and all(re.fullmatch('[0-9a-f]{64}', proof[k]) for k in ('edition', 'preview', 'snapshot')),
                'wrong edition review')
        base.update(editionSha256=proof['edition'], reviewedPreviewSha256=proof['preview'],
                    reviewEvidence='Question maintenance '+proof['snapshot'])
    return item, revised
