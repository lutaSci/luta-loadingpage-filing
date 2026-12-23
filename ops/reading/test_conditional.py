"""Offline only. Exercise the same maintenance, append, tick and notice paths."""
import unittest
from datetime import timedelta
from unittest.mock import patch

import conditional as relay
import delivery
import release
import test_batches
from materialize import schedule, sha


class Conditional(unittest.TestCase):
    def setUp(self):
        case = test_batches.Batches()
        case.setUp()
        self.addCleanup(case.doCleanups)
        self.case = case
        self.root = case.root
        self.host = case.host
        self.at = case.next - timedelta(hours=2)
        self.ops = []
        directory, new = case.prepare(case.batch)
        self.rows = schedule(directory, new)
        self.plan = dict(previous=case.pin, candidate=new, commit='d'*40,
                         maintenance='sha256:'+'b'*64, cutoff=case.next.isoformat(),
                         sitemap=sha(b'unchanged'), revisions=None)
        self.change = dict(self.host.pin, commit=self.plan['commit'])
        self.lab = self.root/'lab'
        self.lab.mkdir()
        self.host.confirm = self.confirm
        self.broken = False
        self.during = None
        def upgrade():
            self.host.pin = self.change
            return self.host
        def arm(unit):
            self.ops.append(unit)
            if self.during == unit:
                raise RuntimeError('interruption')
        self.go = lambda: relay.transition(self.lab, self.root, case.notices, self.plan,
                    lambda: self.at, self.guard, upgrade, arm)
        self.get = patch('release.get', return_value=b'unchanged')
        self.get.start()
        self.addCleanup(self.get.stop)
        self.hostpatch = patch('handoff.Host', return_value=self.host)
        self.hostpatch.start()
        self.addCleanup(self.hostpatch.stop)

    def guard(self):
        if self.during == 'guard':
            raise ValueError('no approval')

    def confirm(self, count):
        if self.broken and self.host.live == self.plan['maintenance']:
            raise ValueError('unhealthy maintenance')

    def test_maintenance_then_append_no_early_release_or_duplicate(self):
        self.go()
        self.assertEqual(self.ops, ['notice', 'publisher'])
        self.assertEqual(self.go(), 'complete')
        self.assertEqual(len(self.ops), 2)
        state = release.load(self.root/'state.json')
        self.assertEqual(len(state['receipts']), 23)
        self.assertEqual(state['maintenance'][-1]['image'], self.plan['maintenance'])
        self.host.pin = release.load(self.root/'install.json')
        self.host.items = self.rows
        case = self.case
        sent = []
        for minute in (-75, -1, 0, 1):
            now = case.next + timedelta(minutes=minute)
            release.tick(self.root, self.rows, self.host, lambda: now)
            state = release.load(self.root/'state.json')
            self.assertEqual(len(state['receipts']), 23 if minute < 0 else 24)
        for _ in range(2):
            delivery.dispatch(case.notices, self.rows, state, lambda _, n: sent.append(n) or {'status':'accepted'},
                              lambda: case.next+timedelta(minutes=3))
        self.assertEqual(sent, ['P31'])

    def test_broken_maintenance_rolls_back_and_holds(self):
        old = self.host.live
        self.broken = True
        with self.assertRaises(ValueError):
            self.go()
        self.assertEqual(self.host.live, old)
        self.assertFalse(self.ops)
        self.assertFalse(release.load(self.root/'state.json').get('maintenance'))
        self.assertTrue((self.root/'hold').exists())
        with self.assertRaises(ValueError):
            self.go()

    def test_failure_starting_watcher_never_arms_publication(self):
        self.during = 'notice'
        with self.assertRaises(RuntimeError):
            self.go()
        self.assertEqual(self.ops, ['notice'])
        self.assertTrue((self.root/'hold').exists())

    def test_interrupt_before_commit_stays_held(self):
        (self.lab/'intent.json').write_text('{}')
        with self.assertRaises(ValueError):
            self.go()
        self.assertFalse(self.ops)

    def test_no_authorization_no_effect(self):
        self.during = 'guard'
        with self.assertRaises(ValueError):
            self.go()
        self.assertFalse(self.host.switches)
        self.assertFalse((self.lab/'intent.json').exists())
        self.assertFalse((self.root/'hold').exists())

    def test_expired_no_effect(self):
        self.at = self.case.next
        with self.assertRaises(ValueError):
            self.go()
        self.assertFalse(self.host.switches)

    def test_authority_is_exact_expiring_and_revocable(self):
        sample = dict(review='b'*64, status='approved', scope=relay.SCOPE, evidence='c'*64,
                      issued=(self.at-timedelta(hours=4)).isoformat(), expires=self.case.next.isoformat())
        relay.authority(sample, 'b'*64, self.at, self.case.next)
        for d in [dict(review='d'*64), dict(status='prepared'), dict(evidence=''),
                  dict(scope=relay.SCOPE[:-1]),dict(expires=self.at.isoformat()),dict(issued=self.case.next.isoformat())]:
            with self.assertRaises(ValueError):
                relay.authority(dict(sample, **d), 'b'*64, self.at, self.case.next)

    def test_reject_missing_or_stale_permit_and_capacity(self):
        with self.assertRaises(ValueError):
            relay.capacity([6000000000,6000000001,2], 8000000000,5807621981)
        with self.assertRaises(ValueError):
            relay.capacity([8000000000]*3,5807621980,5807621981)
        relay.capacity([6000000000]*3,6000000000,5807621981)
        with self.assertRaises(ValueError):
            relay.capacity([6000000000]*3,6000000000,1)


    def test_retention_cannot_substitute_a_protected_image(self):
        rows = [{'plan':f'P{i:02}', 'image':str(i), 'previous':str(i-1)} for i in range(8,31)]
        state = dict(receipts=rows, maintenance=[dict(previous='12', image='backup')])
        targets = {r['plan']:r['image'] for r in rows if r['plan'] in relay.RETIRABLE}
        saved = dict(receipts=rows[:20], maintenance=state['maintenance'], live='27')
        archive = dict(ledger=saved, ids=['25','26','27'])
        relay.verify_targets(state, targets, {}, archive)
        for bad in [dict(targets, P08='12'), dict(targets, P08='30'), dict(targets, P28='28')]:
            with self.assertRaises(ValueError):
                relay.verify_targets(state, bad, {}, archive)
        with self.assertRaises(ValueError):
            relay.verify_targets(state, targets, {}, dict(archive, ids=['25','26','28']))
        with self.assertRaises(ValueError):
            relay.verify_targets(state, targets, {'P25':'busy'}, archive)
