"""Convert a verified local reading batch to private CDN-backed renderer inputs.

No credentials, network, scheduling or approval writes. All outputs are candidates.
"""
import json

from materialize import require, schedule, sha, verified
from media_oss import canonical_cdn_url
from revisions import apply_revision

HEART = {'/site-media/T0251.mp3': '/reading-media/T0251.mp3',
         '/site-media/T0251-cover.png': '/reading-media/T0251-cover.png',
         '/site-media/T08n0251.xml': '/reading-sources/T08n0251.xml'}


def remap(data, urls):
    if isinstance(data, list):
        return [remap(x, urls) for x in data]
    if isinstance(data, dict):
        return {k: remap(v, urls) for k, v in data.items()}
    if isinstance(data, str) and data.startswith(('/reading-media/', '/reading-sources/', *HEART)):
        require(data in urls, 'missing reviewed asset: ' + data)
        return urls[data]
    return data


def prepare(site, bundle, manifest, changes, revision_objects, output):
    """Never modify the approved batch, public base, or original assets."""
    rows = schedule(bundle, manifest)
    require(set(changes) <= {r['plan'] for r in rows}, 'unknown correction')
    books = site / 'src/site/books'
    summaries = json.loads((books / 'catalog.json').read_bytes())
    base = json.loads((site / 'tests/fixtures/reading-baselines.json').read_bytes())['pages']
    require(len(base) == 2 * (len(summaries) + 1), 'base catalogue mismatch')
    urls, inventory, payloads = {}, {}, {}

    def add(name, digest, file, first):
        url = canonical_cdn_url(HEART.get(name, name), digest)
        require(urls.setdefault(name, url) == url, 'inconsistent material ' + name)
        require(file.is_file() and not file.is_symlink() and sha(file.read_bytes()) == digest,
                'changed material ' + name)
        inventory.setdefault(url, dict(first=first, sha256=digest, size=file.stat().st_size,
                                       file=str(file)))

    for route in base.values():
        for name, digest in route['assets'].items():
            add(name, digest, site / 'public' / name.lstrip('/'), 'base')
    xml = '/site-media/T08n0251.xml'
    add(xml, json.loads((books.parent / 'heart-sutra.json').read_bytes())['sourceSha256'],
        site / 'public' / xml[1:], 'base')
    for book in summaries:
        slug = book['pageId']
        payloads[slug] = json.loads((books / (slug + '.json')).read_bytes())
    for row in rows:
        raw = verified(bundle, row['contents'])
        if row['plan'] in changes:
            row, raw = apply_revision(row, raw, revision_objects, changes[row['plan']])
        for route in row['baselines'].values():
            for name, digest in route['assets'].items():
                add(name, digest, bundle / digest, row['plan'])
        require(row['slug'] not in payloads, 'book already present')
        summaries.append(row['book'])
        payloads[row['slug']] = json.loads(raw)

    output.mkdir(mode=0o700)
    for name, obj in [('catalog', summaries), *payloads.items()]:
        (output / (name + '.json')).write_text(json.dumps(remap(obj, urls), ensure_ascii=False))
    return urls, inventory
