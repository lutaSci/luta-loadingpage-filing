"""Send only the verified prefix. No changes to release state or production."""
import fcntl
import hashlib
import json
import os
import time

from announcement import beijing, card, validate
from materialize import approved_dir, previous_count, require, schedule
from release import ROOT, load, now, save

NOTICE_DELAY_SECONDS = 150


def dispatch(directory, items, state, send, clock=now, recoveries=None):
    receipts = state['receipts']
    maintenance = state.get('maintenance', [])
    tip = validate(items, receipts, maintenance, recoveries)
    if not receipts or state.get('pending'):
        return
    require(state['live'] == tip, 'inconsistent current release')
    # Archived receipts were reconciled at activation. Even a missing old
    # notification file must never cause a replay in a later batch.
    archived = previous_count(items)
    require(len(receipts) >= archived, 'incomplete preceding batch')
    for index, receipt in enumerate(receipts[archived:], start=archived):
        plan = receipt['plan']
        require(beijing(receipt['verified']) <= clock(), 'future receipt')
        path = directory / (plan + '.json')
        if path.exists():
            # A crash after the request may have delivered it. Never replay blindly.
            continue
        payload = card(items, receipts, index, maintenance, recoveries)
        body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
        record = dict(plan=plan, version=receipt['version'], verified=receipt['verified'],
                      digest=hashlib.sha256(body.encode()).hexdigest(),
                      attempted=clock().isoformat(), status='sending')
        save(path, record)
        try:
            result = send(payload, plan)
        except Exception:
            save(path, {**record, 'status': 'unknown'})
            raise RuntimeError('delivery outcome unknown: ' + plan) from None
        record.update(result)
        record['finished'] = clock().isoformat()
        save(path, record)
        print('notice', plan, record['status'], flush=True)
        if record['status'] != 'accepted':
            raise RuntimeError('notice not accepted: ' + plan)


def process(directory, send, root=ROOT):
    os.umask(0o077)
    with (directory / 'notify.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        # Wait only for a new receipt. Do not delay startup reconciliation of old ones.
        while not (directory / 'hold').exists() and not (root / 'hold').exists():
            state = load(root / 'state.json')
            if not state['receipts'] or state.get('pending'):
                return
            latest = state['receipts'][-1]
            age = (now() - beijing(latest['verified'])).total_seconds()
            require(age >= 0, 'future receipt')
            if age < NOTICE_DELAY_SECONDS and not (directory / (latest['plan'] + '.json')).exists():
                time.sleep(NOTICE_DELAY_SECONDS - age)
                continue  # Re-read holds and ledger before sending.
            pin = load(root / 'install.json')
            items = schedule(approved_dir(root, pin), pin['manifest'])
            require(items[-1].get('_parent') == pin.get('parent'), 'wrong batch parent')
            if 'content' in pin:
                from release import SITE, scheduled_host
                scheduled_host(SITE, root, pin, items).verify_receipts(state['receipts'])
            recovery_file = root / 'recovery-receipts.json'
            recoveries = load(recovery_file) if recovery_file.exists() else {}
            dispatch(directory, items, state, send, now, recoveries)
            return
