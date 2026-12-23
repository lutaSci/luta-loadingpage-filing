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


def extend(root, notices, previous, candidate, activate=False, clock=now):
    with (root / 'release.lock').open('a') as writer, (notices / 'notify.lock').open('a') as notifier:
        for lock in (writer, notifier):
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        install = root / 'install.json'
        pin = load(install)
        require(pin['manifest'] == previous, 'current pin changed')
        old = schedule(approved_dir(root, pin), previous)
        new_pin = dict(pin, parent=previous, manifest=candidate)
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
        if 'content' in pin:
            from release import scheduled_host
            host = scheduled_host(SITE, root, new_pin, rows)
        else:
            host = Host(SITE, root, pin, old)
        require(host.check() == state['live'], 'live image changed')
        host.confirm(len(old))
        require(host.check() == state['live'] and schedule(directory, candidate) == rows, 'candidate changed')
        check()
        if activate:
            save(install, new_pin)
            require(load(install) == new_pin, 'pin readback failed')
        return rows[len(old)]['plan'], rows[-1]['plan']


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous', help='current approved manifest SHA-256')
    parser.add_argument('candidate', help='separately approved successor SHA-256')
    parser.add_argument(
        '--activate', action='store_true', help='replace install pin only, never start timers'
    )
    args = parser.parse_args()
    span = extend(ROOT, Path('/var/lib/luta-reading-notice'), args.previous, args.candidate, args.activate)
    print('activated' if args.activate else 'checked only', *span)
