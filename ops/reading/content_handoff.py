"""Check a staged private extension. Changing the pin requires explicit activation."""

import argparse
import fcntl
import os
from datetime import datetime
from pathlib import Path

from announcement import render, validate
from feishu_notice import signed_card
from materialize import approved_dir, previous_count, require, schedule, verified
from release import ROOT, SITE, Host, load, now, save


def extend(root, notices, previous, candidate, *, expected, activate=False, clock=now):
    """Offline candidate. The caller verifies the exact authorization and stops existing writers first."""
    from incremental_publish import store_lock
    from release import scheduled_host
    store = root.parent / 'luta-web-content'
    marker = store / 'scheduled'
    journal = root / 'extension-intent.json'
    require(expected['parent'] == previous and expected['manifest'] == candidate, 'wrong approved queue')
    with (root / 'release.lock').open('a') as writer, (notices / 'notify.lock').open('a') as notifier:
        for lock in (writer, notifier):
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        install = root / 'install.json'
        pin = load(install)
        require(pin['manifest'] == previous, 'current pin changed')
        old = schedule(approved_dir(root, pin), previous)
        new_pin = dict(pin, parent=previous, manifest=candidate)
        require(not journal.exists() and pin.get('content') == expected['priorContent']
                and pin.get('commit') == expected['commit'] and pin.get('shell') == expected['shell']
                and pin.get('reading_revisions') == expected['revisions']
                and 'mediaPermit' not in pin, 'prior installation mismatch')
        new_pin['content'] = expected['content']
        directory = approved_dir(root, new_pin)
        rows = schedule(directory, candidate)
        require(
            old[-1]['_parent'] == pin.get('parent')
            and rows[-1]['_parent'] == previous
            and previous_count(rows) == len(old)
            and rows[: len(old)] == old,
            'not a direct extension',
        )
        first = datetime.fromisoformat(rows[len(old)]['slot'])
        require(len(rows) == len(old) + 15 and rows[len(old)]['plan'] == 'P' + str(expected['first'])
                and rows[-1]['plan'] == 'P' + str(expected['last']), 'wrong batch bounds')
        state = load(root / 'state.json')
        receipts = state['receipts']
        require(
            len(receipts) == len(old) and not set(state) - {'live', 'receipts', 'maintenance'},
            'previous batch unfinished',
        )
        recovery = root / 'recovery-receipts.json'
        changes = state.get('maintenance', [])
        require(
            validate(old, receipts, changes, load(recovery) if recovery.exists() else {}) == state['live'],
            'unexpected live image',
        )
        if changes or 'reading_revisions' in pin:
            require(changes and changes[-1].get('reading_revisions') == pin.get('reading_revisions'),
                    'maintenance revisions changed')
        if 'reading_revisions' in pin:
            from revisions import revision_set
            revision_set(root / 'reading-revisions', pin, rows)
        if changes:
            require(changes[-1]['commit'] == pin['commit'], 'stale website base')

        def check():
            require(
                not any(path.exists() for path in (notices / 'hold', root / 'hold', root / 'failure.json')),
                'reconcile before handover',
            )
            require(
                clock() < first and datetime.fromisoformat(receipts[-1]['verified']) <= clock(),
                'invalid handover time',
            )
            require(load(install) == pin and load(root / 'state.json') == state, 'handover interrupted')

        check()
        for receipt in receipts:
            path = notices / (receipt['plan'] + '.json')
            require(path.is_file() and not path.is_symlink(), 'missing prior notice')
            sent = load(path)
            require(
                sent['status'] == 'accepted'
                and all(sent[key] == receipt[key] for key in ('plan', 'version', 'verified')),
                'unresolved prior notice',
            )
        blobs = set()
        for row in rows:
            blobs.add(row['contents'])
            for baseline in row['baselines'].values():
                blobs.update(baseline['assets'].values())
        for blob in blobs:
            verified(directory, blob)
        for index, row in enumerate(rows[len(old) :], start=len(old)):
            slot = datetime.fromisoformat(row['slot'])
            # Use the real serializer with an inert key. No bot config, POST or fake receipts.
            payload = render(rows, index, index + 1, slot, slot)
            require(
                len(signed_card(payload, 'offline-preflight', int(slot.timestamp()))) < 20000,
                'oversize notification, split the proposed batch',
            )
            require(not (notices / (row['plan'] + '.json')).exists(), 'notice collision')
        previous_host = scheduled_host(SITE, root, pin, old)
        host = scheduled_host(SITE, root, new_pin, rows)
        previous_host.verify_receipts(receipts)
        require(host.plan['scope'] == 'scheduled-content-v1'
                and host.plan['programs'] == previous_host.plan['programs']
                and host.version(len(old)) == previous_host.version(len(old)) == state['live']
                and not host.automatic_media, 'unverified predecessor')
        with store_lock(store, scheduled=True):
            require(previous_host.check() == state['live'], 'live version changed')
            previous_host.confirm(len(old))
            require(previous_host.check() == state['live'] and schedule(directory, candidate) == rows,
                    'candidate changed')
            check()
            if activate:
                tmp = store / '.scheduled.prepare'
                require(not os.path.lexists(tmp) and not marker.is_symlink(), 'unsafe marker')
                save(journal, dict(previous=pin, candidate=new_pin, last=receipts[-1]['plan']))
                def change_marker(digest):
                    with tmp.open('x') as f:
                        f.write(digest + '\n')
                        f.flush()
                        os.fsync(f.fileno())
                    tmp.chmod(0o644)
                    os.replace(tmp, marker)
                try:
                    change_marker(new_pin['content'])
                    save(install, new_pin)
                    require(load(install) == new_pin and host.check() == state['live'], 'pin readback failed')
                    host.confirm(len(old))
                    require(clock() < first and load(root/'state.json') == state, 'late extension')
                except Exception:
                    (root/'hold').write_text('reconcile extension before resuming')
                    if load(install) in (pin, new_pin) and marker.read_text().strip() in (pin['content'], new_pin['content']):
                        change_marker(pin['content'])
                        save(install, pin)
                        require(previous_host.check() == state['live'], 'extension recovery failed')
                    raise
                journal.rename(root / ('extension-done-' + candidate + '.json'))
        return rows[len(old)]['plan'], rows[-1]['plan']
