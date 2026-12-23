"""Explicitly provisioned one-shot handover. The installed check-only timers never run this file."""
import argparse
import os
import re
import shutil
import time
from datetime import datetime, timedelta
from pathlib import Path

from announcement import validate
from conditional import authority, checked, locked, transition, verify_evidence
from materialize import approved_dir, require, schedule, sha, verified
import reading_archive as archive
import release
from release import ROOT, SITE, Host, now, run
from revisions import revision_set

NOTICES = ROOT.parent/'luta-reading-notice'
JOB = ROOT.parent/'luta-req017-transfer'
RESULTS = ROOT.parent/'luta-req017-basis'
TIMERS = ['luta-reading.timer', 'luta-reading.service', 'luta-reading-notice.service',
          'luta-req017-check.service', 'luta-req017-rehearse.service',
          'luta-req017-archive.service', 'luta-req017-retention.service',
          'luta-req017-basis.service', 'luta-req017-basis-lab.service', 'luta-req017-basis.timer']


def unit(name):
    return run('systemctl','show', name, '-p', 'ActiveState', '--value')


def auth_file(path, expected):
    require(path.resolve() == path and path.stat().st_uid == 0 and not path.stat().st_mode & 0o077,
            'unsafe approval storage')
    return checked(path, expected)


def verified_plan(plan, rows, old):
    require(len(rows) == 38 and len(old) == 23 and rows[:23] == old and
            all(r['_manifest'] == plan['candidate'] and r['_parent'] == plan['previous']
                for r in rows[23:]), 'not the approved single extension')
    require(len(plan['pages']) == 15 and len(plan['images']) == 16, 'wrong batch size')
    for index, (page, row) in enumerate(zip(plan['pages'], rows[23:]), 31):
        require(page['plan'] == row['plan'] == f'P{index}' and page['slot'] == row['slot']
                and page['slug'] == row['slug'] and len(page['pages']) == 2
                and {e['path'] for e in page['pages']} == set(row['baselines']), 'wrong release')
        for edition in page['pages']:
            base = row['baselines'][edition['path']]
            require(base['reviewedPreviewSha256'] == edition['editionHash']
                    and base['reviewEvidence'].endswith(' '+page['snapshot'])
                    and base['assets'] == page['assets'], 'unapproved edition')
    require(datetime.fromisoformat(plan['cutoff']) <= datetime.fromisoformat(rows[23]['slot'])-timedelta(minutes=75),
            'preparation window lost')


def restore_checks(plan, rows, directory, engine, replay):
    """Read every pinned object and verify all layers before even loading the maintenance image."""
    checked(directory/'manifest.json', plan['candidate'])
    for h in {r['contents'] for r in rows} | {h for r in rows for b in r['baselines'].values() for h in b['assets'].values()}:
        verified(directory, h)
    bindings = {}
    seen = set()
    for n, entry in enumerate(plan['images'], 30):
        info = replay.image(n)
        require(entry['plan'] == 'P'+str(n) and info['manifest'] == entry['manifest']
                and info['image'] == entry['image'] and entry['paths'] == 2*n+2,
                'image mismatch')
        labels = checked_config(info)
        require(labels.get('com.luta.reading.output') == entry['output']
                and 'com.luta.req017.lab' not in labels, 'lab or unreviewed output')
        for layer in info['layers']:
            if layer['digest'] not in seen:
                replay.blob(layer)
                seen.add(layer['digest'])
        if n > 30:
            row = rows[n-8]
            bindings[row['plan']] = dict(commit=plan['commit'], batch=plan['candidate'],
                manifest=entry['manifest'], image=info['image'], slot=row['slot'], version=row['book']['version'])
    require(plan['images'][0]['image'] == plan['maintenance']
            and plan['images'][0]['sitemap'] == plan['sitemap'], 'unbound maintenance')
    engine.guard()
    return bindings


def checked_config(info):
    import json
    return json.loads(info['config'])['config'].get('Labels') or {}


def load_for_probe(engine, replay, n):
    image = replay.image(n)
    require(engine.inspect(image['image']) is None, 'candidate already present, inspect manually')
    engine.guard()
    engine.receive(replay, n, image['image'])
    obj = engine.inspect(image['image'])
    require(obj and archive.stored.matches(obj, image['image'], [])
            and image['diffs'] == obj['RootFS']['Layers'], 'host import mismatch')
    return image['image']


def local_probe(image, n, plan):
    # No public listener, outbound network, credentials, production volume or telemetry.
    routes = plan['probe'][str(n)]
    require(len(routes) == 2*n+5 and all(re.fullmatch(r'/[a-zA-Z0-9./-]+', path)
            and re.fullmatch('[0-9a-f]{64}', expected) for path, expected in routes.items()), 'bad probe')
    commands = ['set -eu', 'nginx', 'test "$(wget -qO- http://127.0.0.1/healthz)" = ok']
    for path, expected in routes.items():
        commands.extend(['wget -qO /tmp/response http://127.0.0.1'+path,
                         'echo "'+expected+'  /tmp/response" | sha256sum -c - >/dev/null'])
    for item in plan['pages'][n-30]['pages']:
        require(re.fullmatch('/global/zh-(tw|cn)/sutras/[a-z0-9-]+', item['path']), 'bad future route')
        commands.append('wget -S -O /dev/null http://127.0.0.1'+item['path']+' 2>&1 | grep -q "404 Not Found"')
    run('docker','run','--rm','--pull=never','--network=none','--memory=128m','--pids-limit=72',
        '--add-host','api.lutaai.com:127.0.0.1','--entrypoint','sh',image,'-c','\n'.join(commands),timeout=150)


def install_programs(plan):
    # The only acceptable update is the approved fast-forward. No fetch, reset or override.
    require(run('git','rev-parse','HEAD',cwd=SITE) == plan['before'], 'different predecessor')
    run('git','merge-base','--is-ancestor',plan['commit'],'origin/main',cwd=SITE)
    run('git','merge','--ff-only','--no-edit',plan['commit'],cwd=SITE)
    require(run('git','rev-parse','HEAD',cwd=SITE) == plan['commit'], 'unapproved checkout')
    for folder in (Path('/opt/luta-reading'), Path('/opt/luta-reading-notice')):
        require(folder.resolve() == folder and folder.is_dir(), 'unsafe program directory')
        for filename, digest in plan['programs'].items():
            require(re.fullmatch('[a-z_]+[.]py', filename), 'invalid program')
            source = SITE/'ops/reading'/filename
            require(sha(source.read_bytes()) == digest and source.resolve() == source, 'program mismatch')
            target = folder/filename
            require(not target.is_symlink(), 'linked service program')
            if target.exists():
                backup = JOB/(folder.name+'.'+filename+'.old')
                require(not backup.exists(), 'previous transfer backup')
                shutil.copyfile(target, backup)
            tmp = folder/('.pending-'+filename)
            with tmp.open('xb') as f:
                f.write(source.read_bytes())
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, target)
            require(sha(target.read_bytes()) == digest, 'install readback')


def arm(kind):
    if kind == 'notice':
        run('systemctl','enable','luta-reading-notice.service')
        run('systemctl','enable','--now','luta-reading-notice.path')
        require(unit('luta-reading-notice.path') == 'active', 'notice path unavailable')
    else:
        require(unit('luta-reading.timer') == 'inactive' and unit('luta-reading-notice.path') == 'active',
                'not ready to enable publisher')
        run('systemctl','enable','--now','luta-reading.timer')
        require(unit('luta-reading.timer') == 'active', 'timer activation failed')


def execute(review, decision):
    require(re.fullmatch('[a-f0-9]{64}', review) and re.fullmatch('[a-f0-9]{64}', decision),
            'missing authorization pins')
    require(os.geteuid() == 0 and JOB.resolve() == JOB and JOB.stat().st_uid == 0
            and not JOB.stat().st_mode & 0o077, 'trusted one-shot directory required')
    plan = auth_file(JOB/'review.json', review)
    cutoff = datetime.fromisoformat(plan['cutoff'])

    def guard():
        permit = auth_file(JOB/'permit.json', decision)
        authority(permit, review, now(), cutoff)
        evidence = JOB/'approval.txt'
        require(evidence.resolve() == evidence and evidence.is_file()
                and sha(evidence.read_bytes()) == permit['evidence'], 'missing independent decision record')
        require(not (JOB/'cancel').exists() and checked(JOB/'review.json', review) == plan,
                'permit revoked or review replaced')
        require(not any(p.exists() for p in [ROOT/'hold', ROOT/'failure.json', NOTICES/'hold']), 'held')
        require(run('timedatectl','show','-p','NTPSynchronized','--value') == 'yes', 'clock not synchronized')

    require(len(plan['maintenancePages']) == 24 and all(
            re.fullmatch('/global/zh-(tw|cn)/sutras/[a-z0-9-]+', p)
            for p in plan['maintenancePages']), 'unbound maintenance paths')
    require(re.fullmatch('[a-f0-9]{40}', plan['commit']) and re.fullmatch('[a-f0-9]{40}', plan['before']),
            'unbound code')
    for name, value in plan['programs'].items():
        require(re.fullmatch('[a-z_]+[.]py', name)
                and sha((Path(__file__).parent/name).read_bytes()) == value, 'runner changed')
    guard()
    if (JOB/'done.json').exists():
        return 'already processed'
    require(not (JOB/'intent.json').exists(), 'partial transition, inspect')
    # One bounded waiter after separate authorization. No timer installation or concurrent publisher.
    while now() < cutoff:
        guard()
        if (RESULTS/'result.json').exists():
            require(checked(RESULTS/'result.json')['status'] == 'awaiting-review', 'host review required')
        if (RESULTS/'cleanup.json').exists() and now() >= datetime.fromisoformat(plan['start']):
            states = [unit(u) for u in TIMERS]
            require('failed' not in states, 'failed predecessor service')
            if all(s == 'inactive' for s in states):
                break
        time.sleep(30)
    guard()
    state = verify_evidence(ROOT.parent, ROOT, NOTICES, plan, shutil.disk_usage(ROOT).free)
    pin = checked(ROOT/'install.json', plan['beforePin'])
    require(pin['commit'] == plan['before'] and pin['manifest'] == plan['previous'], 'old install changed')
    old = schedule(approved_dir(ROOT, pin), plan['previous'])
    history = checked(ROOT.parent/'luta-req017-history/operation/intent.json')
    for image, tags in history['images'].items():
        obj = archive.Engine(ROOT).inspect(image)
        if image in history['targets'].values():
            require(obj is None, 'retired image reappeared')
        else:
            require(obj and sorted(obj.get('RepoTags') or []) == sorted(tags), 'protected image drift')
    require(len(history['images']) == 31 and set(r['image'] for r in state['receipts']) <= set(history['images']),
            'incomplete retention inventory')
    require(validate(old, state['receipts'], state.get('maintenance', []),
                     checked(ROOT/'recovery-receipts.json')) == state['live'], 'invalid history')
    require(Host(SITE, ROOT, pin, old).check() == state['live'], 'site changed')
    require(run('docker','inspect','-f','{{.State.Health.Status}}','applanding') == 'healthy',
            'previous site unhealthy')
    directory = approved_dir(ROOT, dict(pin, parent=plan['previous'], manifest=plan['candidate']))
    rows = schedule(directory, plan['candidate'])
    verified_plan(plan, rows, old)
    upgraded = dict(pin, commit=plan['commit'], reading_revisions=plan['revisions'], archive=plan['archive'])
    changes = revision_set(ROOT/'reading-revisions', upgraded, old)
    require(set(changes) == set(plan['revisedPlans']), 'unexpected corrections')
    for value in changes.values():
        verified(ROOT/'reading-revisions', value['contents'])
    engine = archive.Engine(ROOT)
    replay = archive.open_archive(ROOT, upgraded, directory)
    upgraded['stored'] = restore_checks(plan, rows, directory, engine, replay)
    guard()
    # Check original writers are idle before taking the one-shot reservation.
    require(all(unit(u) == 'inactive' for u in TIMERS), 'active predecessor')
    run('git','merge-base','--is-ancestor',plan['commit'],'origin/main',cwd=SITE)

    def upgrade():
        require(unit('luta-reading-notice.path') in ('active','inactive'), 'notice watcher unavailable')
        require(checked(ROOT/'install.json', plan['beforePin']) == pin, 'predecessor drift')
        run('systemctl','stop','luta-reading-notice.path')
        require(all(unit(u) == 'inactive' for u in TIMERS+['luta-reading-notice.path']), 'old job running')
        require(state == verify_evidence(ROOT.parent, ROOT, NOTICES, plan, shutil.disk_usage(ROOT).free),
                'first-round evidence changed')
        for n in (30, 31):
            guard()
            img = load_for_probe(engine, replay, n)
            local_probe(img, n, plan)
        local_probe(plan['maintenance'], 30, plan)
        release.save(JOB/'host-probe.json', dict(checked=now().isoformat(), images=plan['images'][:2]))
        guard()
        require(Host(SITE, ROOT, pin, old).check() == state['live'], 'unexpected live image')
        require(all(unit(u) == 'inactive' for u in TIMERS+['luta-reading-notice.path']), 'writer restarted')
        require(checked(ROOT/'state.json') == state and checked(ROOT/'install.json') == pin, 'writer drift')
        install_programs(plan)
        return Host(SITE, ROOT, upgraded, rows)

    return transition(JOB, ROOT, NOTICES, plan, now, guard, upgrade, arm)


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('--review-sha256', required=True)
    parser.add_argument('--permit-sha256', required=True)
    args = parser.parse_args()
    with locked(JOB/'one-shot.lock'):
        print(execute(args.review_sha256, args.permit_sha256))
