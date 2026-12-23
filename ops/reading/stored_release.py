"""Bridge a verified OCI replay to classic Docker. No scheduler or autonomous removals."""
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check_id(value):
    require(re.fullmatch('sha256:[0-9a-f]{64}', value), 'invalid digest')
    return value


def verified(path, expected, size=None):
    check_id(expected)
    require(path.is_file() and not path.is_symlink(), 'missing blob')
    if size is not None:
        require(path.stat().st_size == size, 'blob size mismatch')
    data = path.read_bytes()
    require('sha256:'+hashlib.sha256(data).hexdigest() == expected, 'unverified blob')
    return data


class Replay:
    """The index digest comes from the reviewed replay map, never a self-assigned pin."""

    def __init__(self, root, index_id):
        self.root = Path(root).resolve()
        self.index = json.loads(verified(self.root/'index.json', index_id))['manifests']
        require(1 <= len(self.index) <= 61, 'unexpected prefix')
        self.blobs = self.root/'blobs/sha256'
        require(self.blobs.resolve() == self.blobs, 'unexpected link')

    def blob(self, desc):
        key = check_id(desc['digest'])
        return verified(self.blobs/key[7:], key, desc['size'])

    def image(self, number):
        require(30 <= number < 30+len(self.index), 'outside pinned batch')
        entry = self.index[number-30]
        manifest = json.loads(self.blob(entry))
        config = self.blob(manifest['config'])
        record = json.loads(config)
        layers = manifest['layers']
        diffs = record['rootfs']['diff_ids']
        require(record['os'] == 'linux' and record['architecture'] == 'amd64'
                and len(layers) == len(diffs) > 0, 'platform or layers')
        for desc, diff in zip(layers, diffs):
            check_id(desc['digest'])
            check_id(diff)
            require(desc['mediaType'] == 'application/vnd.oci.image.layer.v1.tar+gzip', 'compression')
        # Classic Docker persists the config digest, not the OCI manifest digest.
        return dict(slot=number, manifest=entry['digest'], image=manifest['config']['digest'],
                    diffs=diffs, layers=layers, config=config)

    def stream(self, number, target, output):
        # Tagless load. Only the caller may bind a checked ID after post-load inspection.
        row = self.image(number)
        require(row['image'] == target, 'unexpected image')
        config = check_id(target)[7:]+'.json'
        layers = [d['digest'][7:]+'/layer.tar' for d in row['layers']]
        meta = [dict(Config=config, RepoTags=[], Layers=layers)]
        with tarfile.open(fileobj=output, mode='w|') as archive:
            def write(name, payload):
                header = tarfile.TarInfo(name)
                header.size = len(payload)
                archive.addfile(header, io.BytesIO(payload))
            write(config, row['config'])
            seen = set()
            for name, desc in zip(layers, row['layers']):
                if name not in seen:
                    write(name, self.blob(desc))
                    seen.add(name)
            # A partial transfer cannot supply a complete load manifest.
            write('manifest.json', json.dumps(meta).encode())


def tags(batch, number, image):
    require(31 <= number <= 90 and re.fullmatch('[a-f0-9]{64}', batch), 'unapproved range')
    return ['luta-reading:'+batch[:12]+'-p'+str(number), 'luta-reading:release-'+check_id(image)[7:]]


def matches(info, image, expected_tags):
    return (info['Id'] == image and not info.get('RepoDigests')
            and sorted(info.get('RepoTags') or []) == sorted(expected_tags))


def retirable(present, archived, protected, used, accepted, clean):
    """Caller holds the release lock, verifies tip/receipts and supplies full protected IDs."""
    if not (accepted and clean and present) or len(set(present.values())) != len(present):
        return []
    tip = max(present)
    if not 34 <= tip <= 90 or not all(n in present for n in range(tip-2, tip+1)):
        return []
    return [n for n, image in sorted(present.items())
            if 31 <= n <= tip-3 and archived.get(n) == check_id(image)
            and image not in protected and image not in used]


def prepare(host, count, replay, engine, probe, *, rehearsal=False):
    """Replace only Host.stage's build. The existing tick still owns probe, switch and rollback."""
    require(24 <= count <= len(host.items), 'invalid publication prefix')
    item = host.items[count-1]
    number = count + 7
    batch = host.pin['manifest']
    require(item['plan'] == 'P'+str(number) and item.get('_manifest') == batch
            and item.get('_batch') and item['_parent'] == host.pin['parent'], 'queue mismatch')
    row = replay.image(number)
    image = row['image']
    pin = host.pin['stored'][item['plan']]
    require(pin == dict(commit=host.pin['commit'], batch=batch, manifest=row['manifest'],
                        image=image, slot=item['slot'], version=item['book']['version']), 'unbound image')
    labels = json.loads(row['config'])['config'].get('Labels') or {}
    lab = 'com.luta.req017.lab' in labels
    if rehearsal:
        require(lab and engine.isolated(), 'require isolated lab')
    else:
        require(not lab and item['book']['reviewStatus'] == 'approved', 'candidate only')
    first, _ = tags(batch, number, image)
    engine.guard()
    info = engine.inspect(image)
    if info is None:
        require(engine.inspect(first) is None, 'occupied tag')
        engine.receive(replay, number, image)
        info = engine.inspect(image)
    require(info and info['RootFS']['Layers'] == row['diffs']
            and (matches(info, image, []) or matches(info, image, [first])), 'wrong loaded image')
    if not info.get('RepoTags'):
        engine.guard()
        require(engine.inspect(first) is None, 'occupied tag')
        engine.bind(image, first)
    require(matches(engine.inspect(first), image, [first]), 'missing binding')
    engine.guard()
    probe(image, host.items[:count], host.items)
    return image


def retire_one(batch, number, image, engine, check, journal):
    """Inside the existing owner lock. check revalidates the immutable snapshot on each step.
    Interrupted intent blocks replay. Never attempt to repair or delete unrelated tags.
    """
    pair = tags(batch, number, image)

    def validate(remaining):
        require(check().get(number) == image, 'not a verified retirement candidate')
        require(image not in engine.used() and matches(engine.inspect(image), image, remaining),
                'in use or unexpected references')

    validate(pair)
    journal.begin(number, image)
    for pos, tag in enumerate(pair):
        validate(pair[pos:])
        engine.remove_no_prune(tag)
    require(engine.inspect(image) is None and all(engine.inspect(t) is None for t in pair), 'still present')
    journal.confirm(number, image)


def approved_retirements(host, history_tip, notices, live, replicas, protected, engine):
    """Read inside the release lock. replicas contains only independently restored archive IDs.
    Use the same release history checker as the publisher. Protect both sides of every repair.
    """
    root = host.root
    require(not any((root / name).exists() for name in ('hold','failure.json','intent.json')), 'paused')
    state = json.loads((root/'state.json').read_bytes())
    rows = state['receipts']
    changes = state.get('maintenance', [])
    require(set(state) <= {'receipts','live','maintenance'} and len(rows) <= len(host.items)
            and live == state['live'] == history_tip(rows, changes, host.items), 'unstable ledger')
    protected = set(protected) | {live}
    for change in changes:
        protected.update((change['image'], change['previous']))
    present = {}
    for n, (receipt, item) in enumerate(zip(rows, host.items), 8):
        plan = 'P%02d' % n
        notice = notices.get(plan, {})
        require(receipt['plan'] == item['plan'] == plan and item['slot'] == receipt['slot']
                and receipt['version'] == item['book']['version'] and notice.get('status') == 'accepted'
                and all(notice.get(k) == receipt[k] for k in ('verified','version','plan')), 'unconfirmed')
        if n <= 30:
            continue
        image = check_id(receipt['image'])
        if n >= len(rows)+5:
            require(engine.inspect(image) is not None, 'missing recent rollback')
        if engine.inspect(image) is not None:
            present[n] = image
    if len(rows) < 27:
        return {}
    require(max(present, default=0) == len(rows)+7, 'wrong tip')
    return {n:present[n] for n in retirable(present, replicas, protected, engine.used(), True, True)}
