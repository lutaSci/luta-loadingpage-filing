"""Append-only private batches of approved readings. No public endpoint or Git credentials."""
import copy
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta
from pathlib import Path

from materialize import (
    BEIJING,
    approved_dir,
    materialize,
    previous_count,
    require,
    schedule,
    sha,
)

ROOT = Path('/var/lib/luta-reading')
OBSERVATION = Path('/var/lib/luta-llms')
LOG_TARGET = '/var/log/luta-llms'
SITE = Path('/home/luta-loadingpage-filing')
PUBLIC = 'https://lutaai.com'
LOCAL = 'http://127.0.0.1:8000'
FLAGS = ['.smart-link-homepage-surface.local', '.meta-pixel.local', '/home/caddy/Caddyfile']


def now():
    return datetime.now(BEIJING)


def run(*args, cwd=None, timeout=90, stderr=None):
    return subprocess.check_output(args, cwd=cwd, timeout=timeout, text=True, stderr=stderr).strip()


def load(file):
    return json.loads(file.read_bytes())


def save(file, value):
    tmp = file.with_suffix('.tmp')
    with tmp.open('w') as out:
        json.dump(value, out, indent=2, ensure_ascii=False)
        out.flush()
        os.fsync(out.fileno())
    os.replace(tmp, file)


def image():
    return run('docker', 'inspect', '-f', '{{.Image}}', 'applanding')


def config(site):
    flags = [sha((site / name).read_bytes()) for name in FLAGS]
    path_setting = site / '.posthog-download-path.local'
    # Preserve existing install pins when the optional setting is absent.
    if path_setting.exists() or path_setting.is_symlink():
        require(path_setting.is_file() and not path_setting.is_symlink(), 'invalid download path setting')
        setting = path_setting.read_bytes()
        require(setting in (b'true', b'true\n', b'false', b'false\n'), 'invalid download path value')
        flags.append(sha(setting))
    return flags


# Compare the effective Caddy configuration, not formatting or unrelated vhosts.
# Ignore only terminal, literal, disjoint sibling subdomains on the same listener.
PROTECTED_LABELS = {'www', 'download', 'admin', 'api', 'global', 'app', 'static', 'cdn', 'assets'}


def gateway_scope(config):
    config = copy.deepcopy(config)
    servers = config['apps']['http']['servers']
    require(len(servers) == 1, 'review gateway listeners')
    server = next(iter(servers.values()))
    retained, seen, siblings = [], set(), set()
    for route in server['routes']:
        matches = route.get('match', [])
        require(route.get('terminal') is True and len(matches) == 1
                and set(matches[0]) == {'host'}, 'review shared gateway route')
        hosts = matches[0]['host']
        require(hosts and isinstance(hosts, list), 'missing hosts')
        for name in hosts:
            require(re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+', name) and name not in seen,
                    'ambiguous gateway host')
            seen.add(name)
        label, _, domain = hosts[0].partition('.')
        if len(hosts) == 1 and domain == 'lutaai.com' and label not in PROTECTED_LABELS:
            siblings.add(hosts[0])
        else:
            retained.append(route)
    require('lutaai.com' in seen, 'missing website')
    server['routes'] = retained
    # Keep policy bodies, default policies, shared logging and every protected host.
    logs = server.get('logs', {})
    if 'skip_hosts' in logs:
        logs['skip_hosts'] = [h for h in logs['skip_hosts'] if h not in siblings]
    for policy in config['apps']['tls']['automation']['policies']:
        if 'subjects' in policy:
            policy['subjects'] = [h for h in policy['subjects'] if h not in siblings]
            require(policy['subjects'], 'review independent TLS policy')
    return sha(json.dumps(config, sort_keys=True).encode())


def live_gateway_scope(file_hash):
    def inspect(*command):
        return subprocess.check_output(['docker', 'exec', 'caddy', *command],
                                       stderr=subprocess.DEVNULL, timeout=15)
    path = '/etc/caddy/Caddyfile'
    require(sha(inspect('cat', path)) == file_hash, 'gateway mount mismatch')
    adapted = json.loads(inspect('caddy', 'adapt', '--config', path))
    active = json.loads(inspect('wget', '-qO-', 'http://127.0.0.1:2019/config/'))
    require(active == adapted and sha(inspect('cat', path)) == file_hash, 'gateway runtime mismatch')
    return gateway_scope(active)


def check_host(site, pin):
    require(run('git', 'rev-parse', 'HEAD', cwd=site) == pin['commit'], 'website base moved')
    require(not run('git', 'status', '--porcelain', '--untracked-files=all', cwd=site), 'website checkout dirty')
    flags = config(site)
    if 'gateway_scope' in pin:
        require(live_gateway_scope(flags[2]) == pin['gateway_scope'], 'gateway scope changed')
        flags[2] = pin['flags'][2]
    require(flags == pin['flags'], 'deployment settings changed')


def prepare(site, root, pin, rows):
    # The context contains the current public checkout and only the approved prefix.
    require(shutil.disk_usage(root).free > 3 * 1024**3, 'low disk')
    tag = 'luta-reading:' + pin['manifest'][:12] + '-' + rows[-1]['plan'].lower()
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        with tempfile.TemporaryFile(dir=root) as archive:
            subprocess.run(['git', 'archive', pin['commit']], cwd=site, stdout=archive, check=True)
            archive.seek(0)
            subprocess.run(['tar', '-xf', '-', '-C', tmp], stdin=archive, check=True)
        from revisions import revision_set
        directory = root / 'reading-revisions'
        changes = revision_set(directory, pin, rows)
        materialize(Path(tmp), approved_dir(root, pin), rows, revisions=(directory, changes))
        subprocess.run(['bash', 'deploy.sh', '--reading-build', tmp, tag], cwd=site, check=True, timeout=1200)
    return run('docker', 'image', 'inspect', '-f', '{{.Id}}', tag)


def get(base, path):
    return subprocess.check_output(['curl', '-fsS', '--max-time', '20', '--compressed', base + path], timeout=25)


def verify(base, rows, all_rows):
    get(base, '/healthz')
    sitemap = get(base, '/sitemap.xml').decode()
    require(sitemap.count('/sutras/') == 2 * (8 + len(rows)), 'sitemap count')
    for i, item in enumerate(all_rows):
        for path in item['baselines']:
            require((PUBLIC + path + '</loc>' in sitemap) == (i < len(rows)), 'wrong sitemap prefix')
    latest = rows[-1]
    for url, baseline in latest['baselines'].items():
        text = get(base, url).decode()
        require('rel="canonical" href="' + PUBLIC + url + '"' in text and 'name="robots" content="noindex' not in text, 'indexing')
        require('id="text"' in text and 'id="verse-source"' in text, 'source')
        if baseline.get('contentKind') == 'guide':
            excerpts = text.split('class="guide-excerpt"')[1:]
            require(len(excerpts) == baseline['excerptCount'] > 0, 'excerpts')
            for excerpt in excerpts:
                body, end, _ = excerpt.partition('</article>')
                require(end and 'href="https://cbetaonline.dila.edu.tw/zh/' in body, 'excerpt source')
        else:
            require(text.count('data-sutra-paragraph=') == baseline['paragraphCount'], 'paragraphs')
            require('cbeta.org' in text, 'source')
        require('id="' + baseline['anchor'] + '"' in text, 'sharing anchor')
        library = url.rsplit('/', 1)[0]
        for page in [library, library.rsplit('/', 1)[0]]:
            require('href="' + url + '"' in get(base, page).decode(), 'entry')
    for path, digest in baseline['assets'].items():
        require(sha(get(base, path)) == digest, 'asset ' + path)


def probe(candidate, rows, all_rows):
    # Loopback only, no production volume, compose project or public listener.
    cid = run('docker', 'run', '--pull=never', '--rm', '-d', '-p', '127.0.0.1::80', candidate)
    try:
        endpoint = 'http://' + run('docker', 'port', cid, '80/tcp')
        require(endpoint.startswith('http://127.0.0.1:'), 'not loopback')
        wait_ready(endpoint)
        verify(endpoint, rows, all_rows)
    finally:
        run('docker', 'rm', '-f', cid)


def wait_ready(endpoint):
    for _ in range(30):
        try:
            get(endpoint, '/healthz')
            return
        except subprocess.SubprocessError:
            time.sleep(1)
    raise RuntimeError('not healthy')


def observation_mount(target):
    # Test the immutable image and actual worker permissions before replacing
    # the running container. No writes, networking or host path creation.
    start = OBSERVATION / 'start'
    inbox = OBSERVATION / 'inbox'
    opened, paused, manual = inbox / 'open', inbox / 'capacity-paused', inbox / 'paused'
    try:
        if not start.is_file():
            return None
        if (start.stat().st_size > 16 or manual.exists() or opened.exists() == paused.exists()
                or any(p.is_symlink() for p in (OBSERVATION, start, inbox, opened, paused, manual))):
            raise ValueError('unsafe observation path')
        # Mount the parent during an automatic pause, without reopening it.
        # Nginx records only to open/, including after the observer resumes.
        detail = opened if opened.exists() else paused
        for path in (OBSERVATION, start, inbox, detail):
            info = path.stat()
            if info.st_uid != os.geteuid() or info.st_mode & 0o022:
                raise ValueError('untrusted observation path')
        hour = int(time.time()) // 3600
        first = int(start.read_text())
        if hour >= first + 28 * 24:
            return None
        key = time.strftime('%Y-%m-%dT%H', time.gmtime(max(first, hour) * 3600))
        run('docker', 'run', '--rm', '--pull=never', '--network=none', '--read-only',
            '--user', 'nginx', '--entrypoint', '/bin/sh', '--mount',
            f'type=bind,source={inbox},target={LOG_TARGET}', target, '-ec',
            'test -f "$1" && test ! -L "$1" && test -w "$1"', '_',
            f'{LOG_TARGET}/{detail.name}/{key}', timeout=8, stderr=subprocess.STDOUT)
        return dict(type='bind', source=str(inbox), target=LOG_TARGET, bind={'create_host_path': False})
    except (OSError, ValueError, OverflowError, subprocess.SubprocessError):
        print('WARNING: llms observation unavailable, switching without capture', file=sys.stderr)
        return None


def observation_mount_error(output, source):
    # Ignore warnings before the final daemon error and similarly named binds.
    reason = output.strip().rsplit('\n', 1)[-1]
    if 'mount' not in reason.lower() and 'bind source' not in reason.lower():
        return False
    return any(re.search(re.escape(path) + r"""(?=["',:\s]|$)""", reason)
               for path in (source, LOG_TARGET))


class PromotionHeld(ValueError):
    """A hold interrupted a Compose change. Inspect the prior service before returning."""


def switch(site, root, target, *, rollback=False, content_store=False):
    # Resolve by immutable local ID. Never pull an image or rebuild at promotion.
    require(run('docker', 'image', 'inspect', '-f', '{{.Id}}', target) == target, 'image unavailable')
    tag = 'luta-reading:release-' + target.split(':')[1]
    run('docker', 'tag', target, tag)
    override = root / 'image.json'
    mount = observation_mount(target)

    def replace(volume, *, retry=False):
        app = {'image': tag}
        if volume:
            app['volumes'] = [volume]
        if content_store:
            from content_host import MOUNT
            app.setdefault('volumes', []).append({
                'type': 'bind', 'source': str(root.parent / 'luta-web-content'),
                'target': MOUNT, 'read_only': True, 'bind': {'create_host_path': False},
            })
        save(override, {'services': {'app': app}})
        # A hold can arrive during image tagging, the probe or a failed bind.
        if not rollback and (root / 'hold').exists():
            if retry:
                raise PromotionHeld('hold before mount retry')
            raise ValueError('hold before compose')
        run('docker', 'compose', '-p', 'luta-loadingpage-filing', '-f', 'docker-compose.yml',
            '-f', str(override), 'up', '-d', '--no-build', '--pull', 'never', '--no-deps',
            '--wait', '--wait-timeout', '75', 'app', cwd=site, timeout=120,
            stderr=subprocess.STDOUT if volume else None)

    try:
        replace(mount)
    except subprocess.CalledProcessError as exc:
        # The bind may disappear between the probe and Compose. Never retry
        # timeouts, health failures or unrelated mounts as logging failures.
        error = exc.output or ''
        if not mount or not observation_mount_error(error, mount['source']):
            if mount:
                print(error, file=sys.stderr)
            raise
        print('WARNING: llms mount failed at switch', file=sys.stderr)
        replace(None, retry=True)
    require(image() == target, 'compose image changed')


class Host:
    def __init__(self, site, root, pin, items):
        self.site, self.root, self.pin, self.items = site, root, pin, items

    def check(self):
        check_host(self.site, self.pin)
        require(run('timedatectl', 'show', '-p', 'NTPSynchronized', '--value') == 'yes', 'clock unsynchronized')
        return image()

    def stage(self, count):
        rows = self.items[:count]
        if 'archive' in self.pin:
            from reading_archive import stage
            return stage(self, count, approved_dir(self.root, self.pin), probe)
        candidate = prepare(self.site, self.root, self.pin, rows)
        probe(candidate, rows, self.items)
        return candidate

    def promote(self, target):
        switch(self.site, self.root, target)

    def rollback(self, previous, candidate):
        # A rejected bind can leave the old app healthy, stopped or absent.
        # A daemon error or a third image is never evidence of an absent app.
        present = run('docker', 'ps', '-a', '--filter', 'name=^/applanding$', '--format', '{{.Names}}')
        if present:
            current = self.check()
            require(current in (previous, candidate), 'unexpected image during rollback')
            if current == previous and run('docker', 'inspect', '-f',
                    '{{.State.Running}} {{.State.Health.Status}}', 'applanding') == 'true healthy':
                return
        switch(self.site, self.root, previous, rollback=True)

    def confirm(self, count):
        require(run('docker', 'inspect', '-f', '{{.State.Health.Status}}', 'applanding') == 'healthy', 'unhealthy app')
        for base in (LOCAL, PUBLIC):
            if count:
                verify(base, self.items[:count], self.items)
            else:
                get(base, '/healthz')
                require(get(base, '/sitemap.xml').count(b'/sutras/') == 16, 'base site')


def history_tip(receipts, maintenance, items=()):
    """Fold verified same-catalogue changes between immutable reading receipts."""
    tip = None
    pos = 0
    last_change = None
    for index, receipt in enumerate(receipts):
        if index:
            require(receipt['previous'] == tip, 'broken release history')
            if last_change:
                require(last_change <= datetime.fromisoformat(receipt['started']), 'late maintenance')
        tip = receipt['image']
        verified = datetime.fromisoformat(receipt['verified'])
        catalogue = None
        while pos < len(maintenance) and maintenance[pos]['after'] == receipt['plan']:
            change = maintenance[pos]
            require(change['previous'] == tip and change['image'] != tip, 'broken maintenance history')
            require(re.fullmatch(r'sha256:[a-f0-9]{64}', tip)
                    and re.fullmatch(r'sha256:[a-f0-9]{64}', change['image'])
                    and re.fullmatch(r'[a-f0-9]{40}', change['commit'])
                    and re.fullmatch(r'[a-f0-9]{64}', change['sitemap'])
                    and re.fullmatch(r'[a-f0-9]{64}', change['manifest']), 'invalid maintenance evidence')
            # At a handover the same catalogue may be maintained under either
            # adjacent pin. A later maintenance must never go back to an older pin.
            if items and items[-1].get('_batch'):
                allowed = [row['_manifest'] for row in items[index:index+2]]
                require(change['manifest'] in allowed, 'unrelated maintenance pin')
                if pos and maintenance[pos-1]['after'] == receipt['plan']:
                    require(allowed.index(change['manifest']) >= allowed.index(maintenance[pos-1]['manifest']),
                            'reversed maintenance pins')
            else:
                require(change['manifest'] == maintenance[0]['manifest'], 'queue changed')
            require(not catalogue or change['sitemap'] == catalogue, 'catalogue changed')
            catalogue = change['sitemap']
            last_change = datetime.fromisoformat(change['verified'])
            require(verified <= last_change, 'invalid maintenance time')
            verified, tip = last_change, change['image']
            pos += 1
    require(pos == len(maintenance), 'unexpected maintenance position')
    return tip


def record_maintenance(root, host, previous, target, sitemap_digest, clock=now):
    """Reconcile an already approved and switched image. Never switch or notify here."""
    with (root / 'release.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        path = root / 'state.json'
        snapshot = path.read_bytes()
        data = json.loads(snapshot)
        receipts = data['receipts']
        changes = data.setdefault('maintenance', [])
        require(receipts and [r['plan'] for r in receipts] ==
                [r['plan'] for r in host.items[:len(receipts)]], 'invalid maintenance prefix')
        require(previous == data['live'] == history_tip(receipts, changes, host.items), 'wrong maintenance base')
        require(not any(k in data for k in ('prepared', 'pending', 'attempts', 'builds', 'failures')),
                'reading in progress')
        require(not (root / 'hold').exists() and not (root / 'failure.json').exists(), 'reconcile first')
        require(previous != target and host.check() == target, 'wrong maintenance target')
        host.confirm(len(receipts))
        for base in (LOCAL, PUBLIC):
            require(sha(get(base, '/sitemap.xml')) == sitemap_digest, 'catalogue changed')
        require(host.check() == target and load(root / 'install.json') == host.pin, 'maintenance changed')
        require(path.read_bytes() == snapshot and not (root / 'hold').exists()
                and not (root / 'failure.json').exists(), 'maintenance interrupted')
        changes.append(dict(after=receipts[-1]['plan'], previous=previous, image=target,
                            verified=clock().isoformat(), commit=host.pin['commit'],
                            manifest=host.pin['manifest'], sitemap=sitemap_digest))
        if 'reading_revisions' in host.pin:
            from revisions import revision_set
            revision_set(root / 'reading-revisions', host.pin, host.items[:len(receipts)])
            changes[-1]['reading_revisions'] = host.pin['reading_revisions']
        data['live'] = history_tip(receipts, changes, host.items)
        save(path, data)


def preparation_digest(pin, data, row):
    return sha(json.dumps([pin, data['live'], row['plan'], data['prepared']], sort_keys=True).encode())


def tick(root, items, host, clock=now):
    state = root / 'state.json'
    data = load(state)
    receipts = data['receipts']
    count = len(receipts)
    if 'content' in getattr(host, 'pin', {}):
        host.verify_receipts(receipts)
    require([r['plan'] for r in receipts] == [r['plan'] for r in items[:count]], 'invalid sequence')
    changes = data.get('maintenance', [])
    if items and items[-1].get('_batch'):
        require(items[-1]['_manifest'] == host.pin['manifest'] and items[-1]['_parent'] == host.pin.get('parent')
                and count >= previous_count(items), 'batch not reconciled')
        for row, receipt in zip(items, receipts):
            require(receipt['slot'] == row['slot'] and receipt['version'] == row['book']['version']
                    and set(receipt['urls']) == {PUBLIC + u for u in row['baselines']}, 'release mismatch')
    if receipts:
        require(history_tip(receipts, changes, items) == data['live'], 'inconsistent current release')
    if changes:
        require(receipts and changes[-1]['commit'] == host.pin['commit']
                and (items[-1].get('_batch') or changes[-1]['manifest'] == host.pin['manifest']), 'maintenance pin mismatch')
    if changes or 'reading_revisions' in getattr(host, 'pin', {}):
        require(changes and changes[-1].get('reading_revisions') == host.pin.get('reading_revisions'),
                'maintenance revisions changed')
    if count == len(items) or (root / 'hold').exists():
        return
    row = items[count]
    due = datetime.fromisoformat(row['slot'])
    at = clock()
    # No catch-up outside the bounded retry window. Never consume the next slot.
    if at < due - timedelta(minutes=75) and not data.get('pending'):
        return
    if data.get('prepared') or data.get('pending'):
        require(data.get('prepared') and data.get('prepared_for') == preparation_digest(host.pin, data, row),
                'unverified or stale preparation')
    current = host.check()
    if current == data['live'] and data.get('pending'):
        # A process may die after the intent write but before Compose ran.
        # Confirm the previous public catalogue before allowing a bounded retry.
        require(data['attempts'] < 3, 'switch retry limit')
        host.confirm(count)
        del data['pending']
    if not data.get('pending'):
        require(current == data['live'], 'unexpected manual deployment')
        require(at < due + timedelta(minutes=30), 'missed slot; reconcile')
        if not data.get('prepared'):
            require(data.get('builds', 0) < 3, 'preparation retry limit')
            data['builds'] = data.get('builds', 0) + 1
            save(state, data)
            data['prepared'] = host.stage(count + 1)
            data['prepared_for'] = preparation_digest(host.pin, data, row)
            save(state, data)
            return
        if at < due:
            return
        if 'content' in getattr(host, 'pin', {}):
            # OSS/CDN propagation has a separate retry budget. Do not consume
            # a switch attempt or persist a switch intent until media is ready.
            proof = host.prepare_media(count + 1, clock)
            if proof:
                data['media'] = proof
                at = clock()
                require(due <= at < due + timedelta(minutes=30), 'slot ended during media verification')
        data['attempts'] = data.get('attempts', 0) + 1
        data['pending'] = at.isoformat()
        save(state, data)  # write ahead of the only change to the public site
        require(host.check() == current and not (root / 'hold').exists(), 'state changed')
        try:
            host.promote(data['prepared'])
        except PromotionHeld:
            host.rollback(data['live'], data['prepared'])
            host.confirm(count)
            raise
    actual = host.check()
    require(actual == data['prepared'], 'interrupted switch; inspect before retry')
    try:
        host.confirm(count + 1)
    except Exception:
        data['failures'] = data.get('failures', 0) + 1
        save(state, data)
        if data['failures'] >= 3 and host.check() == actual:
            (root / 'hold').write_text('verification failed; inspect rollback')
            host.rollback(data['live'], actual)
            host.confirm(count)
        raise
    require(host.check() == actual, 'changed during verification')
    require(not (root / 'hold').exists(), 'hold during verification; reconcile pending switch')
    receipts.append(dict(plan=row['plan'], slot=row['slot'], version=row['book']['version'],
                         urls=[PUBLIC + u for u in row['baselines']], started=data['pending'],
                         verified=clock().isoformat(), previous=data['live'], image=actual))
    if 'content' in host.pin:
        receipts[-1].update(content=host.entry(count + 1)['digest'], shell=host.pin['shell'],
                            contentPlan=host.pin['content'])
        if 'media' in data:
            receipts[-1]['media'] = data['media']
        host.verify_receipts(receipts)
    updated = dict(live=actual, receipts=receipts)
    if changes:
        updated['maintenance'] = changes
    save(state, updated)
    if (root / 'failure.json').exists():
        (root / 'failure.json').rename(root / (row['plan'] + '-recovered.json'))
    print('verified', row['plan'], flush=True)
    if 'content' in host.pin:
        host.retain()


def scheduled_host(site, root, pin, items):
    if 'content' in pin:
        require('archive' not in pin, 'mixed delivery modes')
        from content_host import ContentHost
        return ContentHost(site, root, pin, items)
    if items and items[-1].get('_batch'):
        # An already completed legacy queue can still validate history and disarm.
        state = root / 'state.json'
        require(state.is_file() and len(load(state)['receipts']) == len(items),
                'extension requires reviewed content plan')
    require(not (root.parent / 'luta-web-content' / 'scheduled').exists(),
            'scheduled content requires a pinned adapter')
    return Host(site, root, pin, items)


def main():
    os.umask(0o077)
    with (ROOT / 'release.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        pin = load(ROOT / 'install.json')
        try:
            items = schedule(approved_dir(ROOT, pin), pin['manifest'])
            host = scheduled_host(SITE, ROOT, pin, items)
            tick(ROOT, items, host)
            if len(load(ROOT / 'state.json')['receipts']) == len(items):
                run('systemctl', 'disable', '--now', 'luta-reading.timer')
        except Exception as exc:
            save(ROOT / 'failure.json', {'at': now().isoformat(), 'error': str(exc)[:250]})
            raise


if __name__ == '__main__':
    main()
