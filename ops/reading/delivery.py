"""Send only the verified prefix. No changes to release state or production."""
import fcntl
import hashlib
import json
import os

from announcement import beijing, card, validate
from materialize import require, schedule
from release import ROOT, load, now, save


def dispatch(directory, items, state, send, clock=now):
    receipts = state['receipts']
    maintenance = state.get('maintenance', [])
    tip = validate(items, receipts, maintenance)
    if not receipts or state.get('pending'):
        return
    require(state['live'] == tip, 'inconsistent current release')
    for index, receipt in enumerate(receipts):
        plan = receipt['plan']
        require(beijing(receipt['verified']) <= clock(), 'future receipt')
        path = directory / (plan + '.json')
        if path.exists():
            # A crash after the request may have delivered it. Never replay blindly.
            continue
        payload = card(items, receipts, index, maintenance)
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
        if (directory / 'hold').exists() or (root / 'hold').exists():
            return
        state = load(root / 'state.json')
        if not state['receipts']:
            return
        items = schedule(root / 'approved', load(root / 'install.json')['manifest'])
        dispatch(directory, items, state, send)
