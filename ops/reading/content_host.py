"""Content adapter for the existing release.tick ledger; never runs a second timer."""
import json
import os
import re
import shutil
import tempfile
from datetime import timedelta
from pathlib import Path

import release
from incremental_publish import (atomic_switch_current, prune_old_releases,
                                 store_lock, verify_staged_release)
from materialize import previous_count, require, sha, verified
from media_oss import verify_playable

MOUNT = '/usr/share/nginx/content-store'


def tree_hash(directory):
    """The transport excludes build metadata (time and private builder paths)."""
    require(directory.is_dir() and not directory.is_symlink(), 'missing release tree')
    files = {}
    for f in sorted(directory.rglob('*')):
        require(not f.is_symlink(), 'unexpected link')
        if f.is_dir():
            continue
        require(f.is_file(), 'unexpected release entry')
        files[f.relative_to(directory).as_posix()] = sha(f.read_bytes())
    return sha(json.dumps(files, sort_keys=True).encode())


def identity(shell, digest):
    # The historic ledger field "image" identifies the combined deployed version.
    return 'sha256:' + sha((shell + '/' + digest).encode())


def materialize_tree(source, store, digest, count):
    require(tree_hash(source) == digest, 'changed content bundle')
    releases = store / 'releases'
    if not releases.exists():
        releases.mkdir()
        releases.chmod(0o711)  # traverse only, service umask 0077
    require(releases.resolve() == releases and releases.stat().st_mode & 0o001,
            'unsafe or inaccessible release root')
    target = releases / digest
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=releases, suffix='.staging') as work:
            stage = Path(work) / 'content'
            stage.mkdir()
            # The service has UMask=0077; Nginx needs read/traverse access only
            # on the served artefacts, never on the private approval directory.
            stage.chmod(0o755)
            for f in sorted(source.rglob('*')):
                rel = f.relative_to(source)
                dest = stage / rel
                if f.is_dir():
                    dest.mkdir()
                    dest.chmod(0o755)
                elif rel.parent == Path('reading-data/books'):
                    require(re.fullmatch('[a-z0-9-]+[.]json', f.name), 'bad book id')
                    book = store / 'editions' / f.stem / sha(f.read_bytes()) / 'book.json'
                    book.parent.mkdir(parents=True, exist_ok=True)
                    require(book.resolve() == book, 'unsafe book target')
                    if not book.exists():
                        tmp = stage / '.book'
                        shutil.copyfile(f, tmp)
                        tmp.chmod(0o444)
                        os.link(tmp, book)
                        tmp.unlink()
                    os.link(book, dest)
                else:
                    shutil.copyfile(f, dest)
                    dest.chmod(0o444)
            require(tree_hash(stage) == digest, 'staging drift')
            verify_staged_release(stage, count)
            stage.rename(target)
    require(tree_hash(target) == digest, 'unexpected staged release')
    return target


class ContentHost:
    def __init__(self, site, root, pin, items):
        self.site, self.root, self.pin, self.items = site, root, pin, items
        self.store = root.parent / 'luta-web-content'
        self.start = previous_count(items)
        self.bundle = root / 'content-inputs'
        self.plan = json.loads(verified(self.bundle, pin['content']))
        require(self.plan['manifest'] == pin['manifest'] == items[-1]['_manifest']
                and self.plan['parent'] == pin['parent'] == items[-1]['_parent']
                and self.plan['commit'] == pin['commit'] and self.plan['shell'] == pin['shell']
                and re.fullmatch('sha256:[0-9a-f]{64}', pin['shell']), 'content pin mismatch')
        self.entries = self.plan['prefixes']
        self.automatic_media = self.plan.get('mediaMode') == 'oss-versioned-v1'
        require(self.plan.get('mediaMode') in (None, 'oss-versioned-v1')
                and self.automatic_media == ('mediaPermit' in pin), 'media mode mismatch')
        require(self.start and len(self.entries) == len(items) - self.start + 1, 'wrong prefix count')
        if self.automatic_media:
            from scheduled_media import validate_inventory
            validate_inventory(self)
        self.by_id = {}
        for index, entry in enumerate(self.entries, self.start):
            row = items[index-1]
            require((entry['plan'], entry['slot']) == (row['plan'], row['slot'])
                    and re.fullmatch('[0-9a-f]{64}', entry['digest']), 'prefix mismatch')
            self.by_id[self.version(index)] = index
        require(len(self.by_id) == len(self.entries), 'repeated content version')

    def entry(self, count):
        require(self.start <= count <= len(self.items), 'outside batch')
        return self.entries[count - self.start]

    def version(self, count):
        return identity(self.pin['shell'], self.entry(count)['digest'])

    def verify_receipts(self, receipts):
        for count, receipt in enumerate(receipts[self.start:], self.start + 1):
            require(receipt.get('contentPlan') == self.pin['content']
                    and receipt.get('shell') == self.pin['shell']
                    and receipt.get('content') == self.entry(count)['digest']
                    and receipt.get('image') == self.version(count), 'invalid content receipt binding')
            if 'mediaPermit' in self.pin and self.entry(count)['newMedia']:
                from scheduled_media import verify_proof
                verify_proof(self, count, receipt.get('media'))

    def check_shell(self):
        require(self.plan.get('scope') == 'scheduled-content-v1', 'not a reviewed production plan')
        release.check_host(self.site, self.pin)
        require(release.run('timedatectl', 'show', '-p', 'NTPSynchronized', '--value') == 'yes',
                'clock unsynchronized')
        info = json.loads(release.run('docker', 'inspect', 'applanding'))[0]
        require(info['Image'] == self.pin['shell'] and info['State']['Health']['Status'] == 'healthy',
                'wrong shell or unhealthy')
        matches = [m for m in info['Mounts'] if m['Destination'].startswith(MOUNT)]
        require(len(matches) == 1 and matches[0]['Destination'] == MOUNT
                and matches[0]['Source'] == str(self.store) and not matches[0]['RW'], 'wrong mount')

    def check(self):
        self.check_shell()
        require((self.store / 'scheduled').read_text().strip() == self.pin['content'], 'wrong active plan')
        target = os.readlink(self.store / 'current')
        require(re.fullmatch('releases/[0-9a-f]{64}', target), 'wrong content pointer')
        digest = target.split('/')[1]
        actual = identity(self.pin['shell'], digest)
        require(actual in self.by_id and tree_hash(self.store / target) == digest, 'live content changed')
        return actual

    def stage(self, count):
        require(self.check() == self.version(count - 1), 'not the next release')
        digest = self.entry(count)['digest']
        materialize_tree(self.bundle / digest, self.store, digest, count + 7)
        return self.version(count)

    def switch(self, count, previous, rollback=False):
        digest = self.entry(count)['digest']
        with store_lock(self.store, scheduled=True):
            require(self.check() == previous, 'current changed')
            require(tree_hash(self.store / 'releases' / digest) == digest, 'target changed')
            if not rollback:
                require(not (self.root / 'hold').exists(), 'held before switch')
                slot = release.datetime.fromisoformat(self.entry(count)['slot'])
                require(slot <= release.now() < slot + timedelta(minutes=30), 'outside slot')
            atomic_switch_current(self.store, digest)

    def prepare_media(self, count, clock):
        if self.automatic_media and self.entry(count)['newMedia']:
            from scheduled_media import ensure_media
            digest = self.entry(count)['digest']
            require(tree_hash(self.store / 'releases' / digest) == digest, 'target changed')
            self.ready_media = ensure_media(self, count, clock)
            return self.ready_media

    def promote(self, target):
        count = self.by_id[target]
        # Do not request private future objects during the preparation window.
        if self.automatic_media and self.entry(count)['newMedia']:
            require(getattr(self, 'ready_media', None) and self.ready_media['plan'] == self.entry(count)['plan'],
                    'unverified scheduled media')
            from scheduled_media import verify_proof
            verify_proof(self, count, self.ready_media)
            self.ready_media = None
        else:
            for url, digest in self.entry(count)['newMedia'].items():
                verify_playable(url, digest)
        self.switch(count, self.version(count - 1))

    def rollback(self, previous, candidate):
        count = self.by_id[candidate]
        require(previous == self.version(count - 1), 'wrong rollback target')
        self.switch(count - 1, candidate, rollback=True)

    def confirm(self, count):
        require(self.check() == self.version(count), 'wrong live version')
        directory = self.store / 'current'
        paths = {'/sitemap.xml': 'sitemap.xml', '/llms.txt': 'llms.txt',
                 '/.well-known/ard.json': '.well-known/ard.json',
                 '/reading-data/catalog.json': 'reading-data/catalog.json'}
        row = self.items[count-1]
        for url in row['baselines']:
            library = url.rsplit('/', 1)[0]
            home = library.rsplit('/', 1)[0]
            paths.update({url: 'documents'+url+'.html', library: 'documents'+library+'.html',
                          home: home.lstrip('/')+'.html'})
        book = 'reading-data/books/' + row['slug'] + '.json'
        paths['/'+book] = book
        for base in (release.LOCAL, release.PUBLIC):
            release.get(base, '/healthz')
            for url, rel in paths.items():
                require(release.get(base, url) == (directory / rel).read_bytes(), 'readback mismatch: '+url)

    def retain(self):
        with store_lock(self.store, scheduled=True):
            count = self.by_id[self.check()]
            keep = {self.entry(n)['digest'] for n in range(max(self.start, count-1), count+1)}
            # Only this batch's own immutable releases can roll out of retention.
            own = {entry['digest'] for entry in self.entries}
            others = {p.name for p in (self.store / 'releases').iterdir()} - own
            prune_old_releases(self.store, protected_ids=keep | others)


def require_content_upgrade(pin, review):
    require('archive' not in pin and 'archive' not in review
            and re.fullmatch('[a-f0-9]{64}', pin.get('content', ''))
            and pin['content'] == review.get('content')
            and pin.get('shell') == review.get('shell')
            and pin.get('mediaPermit') == review.get('mediaPermit')
            and ('mediaPermit' not in pin or re.fullmatch('[a-f0-9]{64}', pin['mediaPermit']))
            and re.fullmatch('sha256:[a-f0-9]{64}', pin.get('shell', '')),
            'unbound content maintenance')


class ShellUpgrade:
    """One P30 maintenance under conditional.transition before the pin is extended."""

    def __init__(self, site, root, pin, items, previous):
        self.pin, self.items, self.previous = pin, items, previous
        extended = dict(pin, parent=pin['manifest'], manifest=items[-1]['_manifest'])
        self.host = ContentHost(site, root, extended, items)
        require(pin['manifest'] == extended['parent'] and self.host.start == 23,
                'wrong maintenance base')

    def check(self):
        if release.image() == self.previous:
            release.check_host(self.host.site, self.pin)
            return self.previous
        return self.host.check()

    def promote(self, target):
        host = self.host
        require(target == host.version(host.start) and self.check() == self.previous, 'wrong shell target')
        entry = host.entry(host.start)
        require(host.plan.get('scope') == 'scheduled-content-v1', 'not a reviewed production plan')
        with store_lock(host.store, scheduled=True):
            require((host.store / 'scheduled').read_text().strip() == self.pin['content']
                    and not os.path.lexists(host.store / 'current'), 'unexpected store state')
            digest = entry['digest']
            materialize_tree(host.bundle / digest, host.store, digest, host.start + 7)
            require(self.check() == self.previous and not (host.root / 'hold').exists(), 'shell changed')
            atomic_switch_current(host.store, digest)
            release.switch(host.site, host.root, self.pin['shell'], content_store=True)

    def confirm(self, count):
        if release.image() == self.previous:
            for origin in (release.LOCAL, release.PUBLIC):
                release.verify(origin, self.items[:count], self.items)
        else:
            self.host.confirm(count)

    def rollback(self, previous, candidate):
        require(previous == self.previous and candidate == self.host.version(self.host.start)
                and release.image() in (self.pin['shell'], previous), 'foreign shell')
        if release.image() != previous:
            release.switch(self.host.site, self.host.root, previous, rollback=True)
