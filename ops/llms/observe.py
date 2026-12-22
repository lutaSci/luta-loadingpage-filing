"""Temporary llms.txt observer. Independent of the reading release and notification jobs."""
import argparse
import fcntl
import hashlib
import http.client
import json
import os
import re
import shutil
import stat
import sys
import tempfile
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

HOURS, DETAIL, SUMMARY = 28 * 24, 7 * 24, 35 * 24
MAX_BYTES = 16 * 1024**2
VOLUME_LIMIT = 64 * 1024**2
MIN_FREE = 3584 * 1024**2
LINE = re.compile(rb'(GET|HEAD|other) [1-5][0-9]{2} (body|empty) (text|other) '
                  rb'((?:openai|perplexity|claude)_(?:search|user|training)|googlebot|unknown|test|script|audit|probe) ([a-f0-9]{12}|unknown)\n')
PROBE = b'GET 200 body text probe '
ROOT = Path('/var/lib/luta-llms')


def name(hour):
    return datetime.fromtimestamp(hour * 3600, timezone.utc).strftime('%Y-%m-%dT%H')


def save(path, data):
    # A failed write or interrupted rename must leave the last good copy intact.
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data.encode())
            f.flush()
            os.fsync(f.fileno())
            os.replace(tmp, path)
            fd = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        finally:
            tmp.unlink(missing_ok=True)


def read(path):
    return json.loads(path.read_text())


def regular(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError('unsafe file or symlink')
    return True


def digest(path):
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(65536), b''):
            result.update(chunk)
    return result.hexdigest()


def capacity_ok(root, arming=False):
    # A kernel-enforced ceiling also covers bursts or a stopped timer.
    volume = shutil.disk_usage(root)
    return (volume.total <= VOLUME_LIMIT and volume.free >= (32 if arming else 8) * 1024**2
            and all(shutil.disk_usage(p).free >= MIN_FREE for p in ('/', '/var/lib/luta-reading')))


def setup(root, start, gid):
    # No restart or timer tick can extend a window. Activate only after staging.
    inbox = root / 'inbox'
    if (root.is_symlink() or inbox.is_symlink()
            or any(p.name not in ('inbox', 'lost+found') for p in root.iterdir())):
        raise FileExistsError('unsafe or already armed')
    inbox.mkdir(exist_ok=True)
    if inbox.stat().st_dev != root.stat().st_dev or any(inbox.iterdir()):
        raise FileExistsError('inbox not empty')
    (root / 'hours').mkdir(mode=0o700)
    (root / 'checks').mkdir(mode=0o700)
    (root / 'seals').mkdir(mode=0o700)
    stage = inbox / 'stage'
    stage.mkdir()
    for path in (inbox, stage):
        if gid is not None:
            os.chown(path, -1, gid)
        path.chmod(0o750)
    for h in range(start, start + HOURS):
        path = stage / name(h)
        path.touch(exist_ok=False)
        if gid is not None:
            os.chown(path, -1, gid)
        path.chmod(0o620)
    save(root / 'start', str(start))
    stage.rename(inbox / 'open')


def probe():
    conn = http.client.HTTPConnection('127.0.0.1', 8000, timeout=4)
    try:
        conn.request('GET', '/llms.txt', headers={
            'Host': 'lutaai.com', 'User-Agent': 'Luta-TASK397-Coverage/1.0'})
        response = conn.getresponse()
        body = response.read(262145)
        if (response.status != 200 or response.headers.get_content_type() != 'text/plain'
                or response.headers.get_content_charset() != 'utf-8'
                or 'no-store' not in response.getheader('Cache-Control', '')
                or len(body) > 262144 or not body.decode().startswith('# 汝塔 LUTA')
                or b'\nBase URL: https://lutaai.com/\n' not in body):
            raise ValueError('bad directory response')
        return hashlib.sha256(body).hexdigest()
    finally:
        conn.close()


def check(root, hour, slot, fetch):
    # A response alone does not prove that the log writer is working.
    marker = root / 'checks' / name(hour)
    raw = root / 'inbox/open' / name(hour)
    if not regular(raw):
        raise ValueError('missing current detail')
    checks = read(marker) if regular(marker) else {}
    if not isinstance(checks, dict):
        raise ValueError('invalid probe record')
    if str(slot) in checks:
        return
    with raw.open('rb') as stream:
        stream.seek(0, os.SEEK_END)
        digest = fetch()
        for _ in range(10):
            for line in stream.readlines(65536):
                if line.startswith(PROBE) and LINE.fullmatch(line):
                    instance = line.split()[-1].decode()
                    if instance != 'unknown':
                        checks[str(slot)] = [instance, digest]
                        save(marker, json.dumps(checks))
                        return
            time.sleep(.05)
    raise ValueError('probe not captured')


def summarize(stream, checks):
    counts = Counter()
    versions = {}
    for instance, digest in checks.values():
        if not re.fullmatch('[a-f0-9]{12}', instance) or not re.fullmatch('[a-f0-9]{64}', digest):
            raise ValueError('invalid probe')
        if versions.setdefault(instance, digest) != digest:
            raise ValueError('directory changed within instance')
    # A burst between ticks may exceed the soft limit. Bound each read even
    # for a corrupt record without a newline, under the service memory cap.
    checksum = hashlib.sha256()
    for line in iter(lambda: stream.readline(128), b''):
        checksum.update(line)
        if not LINE.fullmatch(line):
            raise ValueError('malformed record')
        counts[line.decode().strip()] += 1
    instances = {key.split()[-1] for key in counts}
    proof = Counter(v[0] for v in checks.values())
    logged = all(counts['GET 200 body text probe ' + i] >= n for i, n in proof.items())
    complete = (set(checks) == {str(i) for i in range(12)} and logged
                and instances == set(versions))
    return dict(counts=counts, versions=versions, checks=len(checks), complete=complete,
                sha256=checksum.hexdigest())


def rollup(root, hour, now, inbox=None):
    if now <= hour:
        raise ValueError('open hour')
    raw = (inbox if inbox is not None else root / 'inbox/open') / name(hour)
    marker = root / 'checks' / name(hour)
    dest = root / 'hours' / name(hour)
    seal = root / 'seals' / name(hour)
    if not regular(raw):
        raise ValueError('missing detail')
    if raw.stat().st_size > VOLUME_LIMIT:
        raise ValueError('oversize hour')
    has_marker = regular(marker)
    with raw.open('rb') as stream:
        result = summarize(stream, read(marker) if has_marker else {})
    result['marker'] = digest(marker) if has_marker else None
    result['hour'] = name(hour)
    if regular(dest):
        if read(dest) != result:
            raise ValueError('sealed hour changed')
    else:
        save(dest, json.dumps(result, sort_keys=True))
        if not result['complete']:
            print('WARNING: incomplete observation hour', name(hour), file=sys.stderr)
    if read(dest) != result:
        raise ValueError('summary verification failed')
    if not regular(seal):
        save(seal, digest(dest))
    return verified(root, hour)


def verified(root, hour):
    path = root / 'hours' / name(hour)
    seal = root / 'seals' / name(hour)
    if not regular(path) or not regular(seal) or digest(path) != seal.read_text():
        raise ValueError('unverified summary')
    row = read(path)
    if row['hour'] != name(hour):
        raise ValueError('wrong hour')
    return row


def report(root, start, now):
    total = Counter()
    daily = Counter()
    candidates = Counter()
    gaps = []
    end = min(now, start + HOURS)
    for h in range(start, end):
        path = root / 'hours' / name(h)
        if not regular(path):
            gaps.append(name(h))
            continue
        row = verified(root, h)
        if not row['complete']:
            gaps.append(name(h))
        for key, count in row['counts'].items():
            method, status, body, mime, source, instance = key.split()
            total[method, status, source] += count
            if (method, status, body, mime) == ('GET', '200', 'body', 'text') and (
                    instance in row['versions'] and source not in ('test', 'probe', 'audit')):
                candidates[source] += count
                daily[name(h)[:10], source] += count
    lines = ['# llms.txt observation', '', f'{name(start)} to {name(end)} UTC (exclusive)',
             f'Hours passing sampled checks: {end-start-len(gaps)}/{end-start}',
             'Gaps: ' + (', '.join(gaps) or 'none detected'),
             'Missing coverage is unknown. A response does not prove AI use.',
             '', 'Source label (unverified) | Candidate responses', '--- | ---']
    lines.extend(f'{key} | {value}' for key, value in sorted(candidates.items()))
    lines.extend(['', 'Method | Status | Source | All requests', '--- | --- | --- | ---'])
    lines.extend(f'{m} | {s} | {k} | {v}' for (m, s, k), v in sorted(total.items()))
    lines.extend(['', 'UTC date | Source | Candidate responses', '--- | --- | ---'])
    lines.extend(f'{day} | {k} | {v}' for (day, k), v in sorted(daily.items()))
    return '\n'.join(lines) + '\n'


def reconcile(root, h, hour, remove, closing, inbox):
    key = name(h)
    raw = inbox / key
    marker = root / 'checks' / key
    summary = root / 'hours' / key
    seal = root / 'seals' / key
    has_raw, has_marker = regular(raw), regular(marker)
    if hour <= h + DETAIL:
        if not has_raw:
            raise ValueError('missing detail')
        if closing or not regular(summary) or not regular(seal):
            rollup(root, h, hour, inbox)
        return

    if not has_raw and not regular(summary) and hour > h + SUMMARY:
        if has_marker or regular(seal):
            raise ValueError('orphan evidence')
        return
    row = rollup(root, h, hour, inbox) if has_raw else verified(root, h)
    if has_raw:
        remove.append((raw, row['sha256']))
    if has_marker:
        remove.append((marker, row['marker']))
    if hour > h + SUMMARY:
        remove.append((summary, seal.read_text()))
        remove.append((seal, digest(seal)))


def finish(root, start, end):
    final, seal = root / 'report.md', root / 'report.sha256'
    if not regular(seal):
        # Rebuilding from only the remaining summaries would erase history.
        if not all(regular(root / 'hours' / name(h)) for h in range(start, end)):
            raise ValueError('missing report proof after expiry')
        text = report(root, start, end)
        if not regular(final):
            save(final, text)
        if final.read_text() != text:
            raise ValueError('final report verification failed')
        save(seal, hashlib.sha256(text.encode()).hexdigest())
    if not regular(final) or digest(final) != seal.read_text():
        raise ValueError('report changed: expiry paused')


def can_record(root, inbox):
    return capacity_ok(root) and sum(f.lstat().st_size for f in inbox.iterdir()) < MAX_BYTES


def tick(root, now, fetch=probe):
    opened = root / 'inbox/open'
    paused = root / 'inbox/capacity-paused'
    manual = root / 'inbox/paused'
    if any(path.is_symlink() for path in (root, opened.parent, opened, paused, manual,
                                          root / 'hours', root / 'checks', root / 'seals', root / 'start')):
        raise ValueError('unsafe observation directory')
    start = int((root / 'start').read_text())
    hour, slot = now // 3600, now % 3600 // 300
    end = start + HOURS
    if hour < start:
        return
    if manual.exists() or opened.exists() == paused.exists():
        raise ValueError('inbox missing, ambiguous or manually paused')
    inbox = opened if opened.exists() else paused
    if not inbox.is_dir() or inbox.stat().st_dev != root.stat().st_dev:
        raise ValueError('unsafe observation volume')
    if hour < end and inbox == opened and not can_record(root, inbox):
        inbox.rename(paused)
        inbox = paused

    # Capacity stops writes, not verification, expiry or final reporting.
    failure = None
    if hour < end and inbox == opened:
        try:
            check(root, hour, slot, fetch)
        except (ValueError, OSError, http.client.HTTPException) as exc:
            failure = exc
    closing = hour >= end and not regular(root / 'report.sha256')
    remove = []
    for h in range(start, min(hour, end)):
        try:
            reconcile(root, h, hour, remove, closing, inbox)
        except (ValueError, OSError, TypeError, AttributeError, KeyError) as exc:
            if failure is None:
                failure = exc
            print('ERROR: cannot verify hour', name(h), file=sys.stderr)
            if isinstance(exc, OSError):
                break
    if failure is not None:
        raise failure
    if hour >= end:
        finish(root, start, end)
    for path, expected in remove:
        if not regular(path) or digest(path) != expected:
            raise ValueError('expiry batch changed')
    for path, expected in remove:
        if not regular(path) or digest(path) != expected:
            raise ValueError('expiry target changed')
        path.unlink()
    if hour < end and inbox == paused:
        if not can_record(root, paused):
            raise ValueError('capacity guard: recording paused')
        paused.rename(opened)
        # The next scheduled probe proves recovery. Never backfill the paused slot.
        print('Recording reopened, awaiting next probe', file=sys.stderr)
    if hour >= end + SUMMARY:
        if regular(root / 'finished'):
            raise ValueError('unexpected completion marker')
        (root / 'start').rename(root / 'finished')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('arm', 'tick', 'report'))
    parser.add_argument('--start-utc', type=lambda s: datetime.strptime(s, '%Y-%m-%dT%H'))
    parser.add_argument('--nginx-gid', type=int)
    args = parser.parse_args()
    os.umask(0o077)
    now = int(time.time())
    if args.action == 'arm':
        if not args.start_utc or not args.nginx_gid or args.nginx_gid < 0:
            parser.error('explicit future UTC hour and worker group required')
        start = int(args.start_utc.replace(tzinfo=timezone.utc).timestamp()) // 3600
        if start * 3600 <= now:
            parser.error('cannot backdate a trial')
        ROOT.mkdir(mode=0o700, exist_ok=True)
        if not capacity_ok(ROOT, arming=True):
            parser.error('require a bounded observer volume and sufficient host/release space')
        setup(ROOT, start, args.nginx_gid)
    elif args.action == 'report':
        final = ROOT / 'report.md'
        seal = ROOT / 'report.sha256'
        if regular(final) or regular(seal):
            if not regular(final) or not regular(seal) or digest(final) != seal.read_text():
                raise ValueError('invalid final report')
            print(final.read_text())
        else:
            start = int((ROOT / 'start').read_text())
            if now // 3600 >= start + HOURS:
                raise ValueError('final report unavailable')
            print(report(ROOT, start, max(start, now // 3600)))
    else:
        with (ROOT / 'start').open() as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            tick(ROOT, now)


if __name__ == '__main__':
    main()
