"""Expand an approved prefix into an isolated copy of the reviewed website."""
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

BEIJING = timezone(timedelta(hours=8))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verified(root, digest):
    require(re.fullmatch('[a-f0-9]{64}', digest), 'invalid digest')
    file = root / digest
    require(not file.is_symlink(), 'unexpected link')
    data = file.read_bytes()
    require(sha(data) == digest, 'changed material ' + digest)
    return data


def schedule(root, expected):
    data = (root / 'manifest.json').read_bytes()
    require(sha(data) == expected, 'unapproved manifest')
    items = json.loads(data)['items']
    require(len(items) == 23, 'incomplete batch')
    seen = set()
    for n, item in enumerate(items, 8):
        slug = item['slug']
        require(item['plan'] == f'P{n:02}', 'wrong sequence')
        due = datetime(2026, 12, 13, 8 if n % 2 else 22, tzinfo=BEIJING) + timedelta(days=(n-5)//2)
        require(item['slot'] == due.isoformat(), 'unexpected slot')
        require(re.fullmatch('[a-z0-9-]+', slug) and slug not in seen, 'bad slug')
        seen.add(slug)
        require(item['book']['reviewStatus'] == 'approved' and item['book']['pageId'] == slug, 'not approved')
        require(set(item['baselines']) == {f'/global/zh-{loc}/sutras/{slug}' for loc in ('tw', 'cn')}, 'route mismatch')
    return items


def materialize(site, root, items):
    books = site / 'src/site/books'
    catalog = books / 'catalog.json'
    index = books.parent / 'edition.js'
    sitemap = site / 'public/sitemap.xml'
    baselines = site / 'tests/fixtures/reading-baselines.json'
    records = json.loads(baselines.read_text())
    titles = json.loads(catalog.read_text())
    require(len(titles) == 7 and len(records['pages']) == 16, 'unexpected initial catalogue')
    mapping = index.read_text()
    xml = sitemap.read_text()
    for row in items:
        slug = row['slug']
        book = books / (slug + '.json')
        require(not book.exists(), 'book already present')
        book.write_bytes(verified(root, row['contents']))
        titles.append(row['book'])
        loader = "  '%s': () => import('./books/%s.json', { with: { type: 'json' } })," % (slug, slug)
        mapping = mapping.replace('const bookFiles = {', 'const bookFiles = {\n' + loader)
        for url, spec in row['baselines'].items():
            require(url not in records['pages'], 'route already present')
            records['pages'][url] = spec
            xml = xml.replace('</urlset>', f'  <url><loc>https://lutaai.com{url}</loc></url>\n</urlset>')
            for name, digest in spec['assets'].items():
                require(re.fullmatch(r'/reading-(media|sources)/[\w.-]+\.(jpg|png|mp3|xml)', name), 'bad asset path')
                dest = site / ('public' + name)
                data = verified(root, digest)
                if dest.exists():
                    require(dest.read_bytes() == data, 'shared asset conflict')
                else:
                    dest.write_bytes(data)
    catalog.write_text(json.dumps(titles, ensure_ascii=False, indent=2) + '\n')
    index.write_text(mapping)
    sitemap.write_text(xml)
    baselines.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    import sys
    site, root, digest, count = sys.argv[1:]
    items = schedule(Path(root), digest)
    require(0 < int(count) <= len(items), 'prefix out of range')
    materialize(Path(site), Path(root), items[:int(count)])
