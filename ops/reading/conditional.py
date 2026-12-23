"""One-shot maintenance and extension. Never schedules, signs or sends a notification."""
import fcntl
import json
import re
from contextlib import contextmanager
from datetime import datetime

import handoff
import release
from materialize import require, sha

SCOPE = ['engineering', 'maintenance', 'batch', 'switch', 'verified-notices']
FLOOR = 5807621981
RETIRABLE = {'P08','P09','P19','P20','P23','P24','P25','P26','P27'}


def verify_targets(state, targets, skipped, checkpoint):
    rows = state['receipts']
    images = {r['plan']:r['image'] for r in rows}
    changes = state.get('maintenance', [])
    protected = {rows[0]['previous'], *(r['image'] for r in rows[-3:])}
    for item in changes:
        protected.update([item['previous'], item['image']])
    require(set(targets) | set(skipped) == RETIRABLE and not set(targets).intersection(skipped)
            and len(set(images.values())) == 23 and not protected.intersection(targets.values())
            and all(images[key] == image for key, image in targets.items()), 'unsafe retention record')
    require(checkpoint['ids'] == [images[k] for k in ('P25','P26','P27')]
            and checkpoint['ledger'] == dict(live=images['P27'], receipts=rows[:20], maintenance=changes),
            'invalid P27 archive checkpoint')


def authority(permit, review, at, cutoff):
    require(permit['status'] == 'approved' and permit['review'] == review and permit['scope'] == SCOPE
            and re.fullmatch('[0-9a-f]{64}', permit['evidence']), 'missing independent approval')
    require(datetime.fromisoformat(permit['issued']) <= at < datetime.fromisoformat(permit['expires'])
            <= cutoff, 'outside approval period')


def capacity(samples, current, minimum):
    require(len(samples) == 3 and all(type(n) is int for n in samples)
            and min(current, *samples) >= minimum >= FLOOR, 'capacity requires review')


def checked(file, digest=None):
    require(file.is_file() and not file.is_symlink(), 'missing or linked evidence')
    raw = file.read_bytes()
    require(digest is None or sha(raw) == digest, 'evidence changed')
    return json.loads(raw)


def verify_evidence(parent, root, notices, plan, current):
    """Match independent old/new results to the actual, still unmodified P30 ledger."""
    base = parent/'luta-req017-basis'
    old = parent/'luta-req017-check'
    op = parent/'luta-req017-history/operation'
    result = checked(base/'result.json')
    cleanup = checked(base/'cleanup.json')
    require(result['status'] == 'awaiting-review' and result['authorized'] is False
            and result['basis'] == plan['basis'] and cleanup['inputsRemoved'] is True
            and result['sourceCount'] == 71 and result['chunks'] == 39, 'basis or cleanup incomplete')
    lab = result['rehearsal']
    inputs = {k:v for k,v in result.items() if k not in
              ('status', 'observedAfter', 'rehearsal', 'authorized', 'completedAt')}
    require(lab['inputs'] == sha(json.dumps(inputs, sort_keys=True).encode())
            and lab['deploymentAuthorized'] is False, 'different lab inputs')
    require(lab['status'] == 'isolated-rehearsal-complete' and lab['basis'] == plan['basis']
            and lab['actualPrevious'] == result['live'] and lab['releaseTests'] == 70
            and lab['cumulative'] == 61 and lab['reviewedPaths'] == 144 and lab['noticesRendered'] == 60
            and lab['notificationsSent'] == 0 and lab['published'] is False
            and lab['formalApproval'] is False, 'incomplete basis lab')
    retained = checked(op/'result.json', result['retention'])
    require(retained['status'] in ('awaiting-review', 'partial-review')
            and retained['latest'] == ['P28', 'P29', 'P30']
            and retained['state'] == result['source'], 'retention mismatch')
    capacity(retained['samples'], current, plan['minimum'])
    history = checked(op/'intent.json')
    hashes = history['hashes']
    require(sorted(retained['removed']) == result['removed'] and retained['skipped'] == result['skipped']
            and history['skipped'] == retained['skipped'] and set(history['targets']) == set(retained['removed'])
            and history['freeBefore'] == retained['before']
            and min(retained['samples']) == retained['capacity']['free'], 'retention evidence changed')
    for slot, image in history['targets'].items():
        require(re.fullmatch('P[0-9]{2}', slot), 'bad removal slot')
        item = checked(op/(slot+'.json'))
        require(item['image'] == image and sorted(item['removedTags']) == sorted(history['images'][image]),
                'removal record changed')
    gate = checked(old/'gate.json', hashes[str(old/'gate.json')])
    first = checked(old/'result.json', hashes[str(old/'result.json')])
    require(gate == result['first'] and gate['last'] == 'P30' and gate['pin'] == plan['previous']
            and gate['status'] == 'first-round-verified' and gate['previousImage'] == result['live']
            and gate['receipts'] == gate['noticeAccepted'] == 23 and gate['urls'] == 62
            and first['status'] == 'awaiting-user-review' and first['releaseTests'] == 47
            and first['cumulative'] == 61 and first['gateSha256'] == hashes[str(old/'gate.json')]
            and first['published'] is False and first['formalApproval'] is False, 'invalid earlier checks')
    state = checked(root/'state.json', result['source'])
    checkpoint = checked(op/'checkpoint27.json')
    verify_targets(state, history['targets'], retained['skipped'], checkpoint)
    require(len(history['images']) - len(history['targets']) == retained['retained']
            and retained['status'] == ('partial-review' if retained['skipped'] else 'awaiting-review')
            and retained['capacity']['free'] - retained['before'] == retained['delta']
            and retained['capacity']['sameDiskDeduplicatedMinimum'] == FLOOR
            and hashes[str(root/'state.json')] == result['source'], 'inconsistent retention totals')
    for image in set(checkpoint['ids']) | set(history['targets'].values()):
        require(re.fullmatch('sha256:[0-9a-f]{64}', image), 'invalid archive ID')
        checked(op.parent/'vault/images'/image[7:], image[7:])
    require(state == history['state'] and state['live'] == result['live'] and len(state['receipts']) == 23
            and state['receipts'][-1]['image'] == state['live']
            and set(state) <= {'live', 'maintenance', 'receipts'}, 'unexpected state')
    for file in [root/'install.json', root/'image.json', root/'recovery-receipts.json', root/'approved/manifest.json']:
        checked(file, hashes[str(file)])
    for i, row in enumerate(state['receipts'], 8):
        key = row['plan']
        notice = checked(notices/(key+'.json'), gate['notices'][key])
        require(key == f'P{i:02}' and gate['notices'][key] == hashes[str(notices/(key+'.json'))]
                and notice['status'] == 'accepted'
                and all(row[k] == notice[k] for k in ('plan', 'version', 'verified')), 'unreconciled notice')
    return state


@contextmanager
def locked(path):
    with path.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def transition(lab, root, notices, plan, clock, guard, upgrade, arm):
    """Exclusive decision, ordinary record and handoff locks, no automatic replay of an intent."""
    cutoff = datetime.fromisoformat(plan['cutoff'])
    intent = lab/'intent.json'
    done = lab/'done.json'
    binding = sha(json.dumps(plan, sort_keys=True).encode())

    def ready():
        require(clock() < cutoff and not any(p.exists() for p in
                [lab/'cancel', root/'hold', root/'failure.json', notices/'hold']), 'expired or held')
        guard()

    with locked(lab/'transfer.lock'):
        if done.exists():
            require(checked(done)['binding'] == binding, 'other completed handoff')
            return 'complete'
        require(not intent.exists(), 'reconcile interrupted transfer')
        ready()
        before = checked(root/'state.json')
        old = checked(root/'install.json')
        require(old['manifest'] == plan['previous'] and len(before['receipts']) == 23
                and before['receipts'][-1]['plan'] == 'P30', 'incorrect base')
        previous = before['live']
        target = plan['maintenance']
        with locked(root/'release.lock'), locked(notices/'notify.lock'):
            ready()
            require(before == checked(root/'state.json') and old == checked(root/'install.json'), 'writer race')
            release.save(intent, dict(binding=binding, previous=previous, target=target,
                                      old=old, started=clock().isoformat()))
        host = None
        switching = False
        try:
            with locked(root/'release.lock'), locked(notices/'notify.lock'):
                ready()
                require(before == checked(root/'state.json') and old == checked(root/'install.json'), 'late writer')
                host = upgrade()
                if 'content' in plan or 'content' in host.pin:
                    from content_host import require_content_upgrade
                    require_content_upgrade(host.pin, plan)
                require(host.check() == previous and host.pin['commit'] == plan['commit']
                        and host.pin['manifest'] == plan['previous']
                        and host.pin.get('reading_revisions') == plan['revisions'], 'wrong upgrade')
                ready()
                release.save(root/'install.json', host.pin)
                switching = True
                host.promote(target)
                host.confirm(23)
                for path, expected in plan.get('maintenancePages', {}).items():
                    for origin in (release.LOCAL, release.PUBLIC):
                        require(sha(release.get(origin, path)) == expected, 'unverified maintained page')
                ready()
            release.record_maintenance(root, host, previous, target, plan['sitemap'], clock)
            switching = False
            state = checked(root/'state.json')
            require(state['receipts'] == before['receipts'] and state['live'] == target, 'ledger drift')
            for activate in (False, True):
                ready()
                require(host.check() == target and checked(root/'state.json') == state, 'changed during transfer')
                handoff.extend(root, notices, plan['previous'], plan['candidate'], activate, clock)
            require(checked(root/'install.json') == dict(host.pin, parent=plan['previous'],
                    manifest=plan['candidate']) and checked(root/'state.json') == state, 'activation mismatch')
            for unit in ('notice', 'publisher'):
                ready()
                require(host.check() == target and checked(root/'state.json') == state
                        and checked(root/'install.json') == dict(host.pin, parent=plan['previous'],
                        manifest=plan['candidate']), 'changed during activation')
                arm(unit)
            release.save(done, dict(binding=binding, image=target, activated=clock().isoformat()))
            return 'complete'
        except Exception:
            # A partial handoff is never replayed. Only roll back an unrecorded, owned switch.
            with (root/'hold').open('a') as hold:
                hold.write('conditional handoff requires reconciliation\n')
            if switching:
                with locked(root/'release.lock'), locked(notices/'notify.lock'):
                    if checked(root/'state.json') == before:
                        host.rollback(previous, target)
                        host.confirm(23)
                        require(host.check() == previous, 'unverified rollback')
            raise
