import copy
import json
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import announcement
import delivery
import release
from test_announcement import fixture


def gateway(extra=()):
    hosts = ['lutaai.com', 'www.lutaai.com', 'download.lutaai.com', *extra]
    routes = [dict(match=[dict(host=[h])], terminal=True, handle=[{'handler': 'reverse_proxy'}])
              for h in hosts]
    server = dict(listen=[':443'], logs=dict(skip_hosts=hosts), routes=routes)
    policy = dict(subjects=hosts, issuers=['test'])
    return dict(apps=dict(http=dict(servers=dict(srv0=server)), tls=dict(automation=dict(policies=[policy]))))


class Gateway(unittest.TestCase):
    def test_isolated_site_does_not_change_pin(self):
        a = gateway()
        b = gateway(['tools.lutaai.com'])
        self.assertEqual(release.gateway_scope(a), release.gateway_scope(b))
        b['apps']['http']['servers']['srv0']['routes'][-1]['handle'][0]['upstream'] = 'another'
        self.assertEqual(release.gateway_scope(a), release.gateway_scope(b))

    def test_protected_changes_fail_closed(self):
        a = gateway()
        digest = release.gateway_scope(a)
        for name in ['lutaai.com', '*.lutaai.com', 'WWW.LUTAAI.COM', 'www.lutaai.com.', 'a.{host}']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                release.gateway_scope(gateway([name]))
        for change in ['routing', 'download', 'tls', 'listener', 'global']:
            b = copy.deepcopy(a)
            server = b['apps']['http']['servers']['srv0']
            if change == 'routing':
                server['routes'][0]['handle'][0]['upstream'] = 'other'
            elif change == 'download':
                server['routes'][2]['handle'].append({'handler': 'redirect'})
            elif change == 'tls':
                b['apps']['tls']['automation']['policies'][0]['issuers'] = []
            elif change == 'listener':
                server['listen'] = [':80']
            else:
                b['admin'] = {'disabled': True}
            self.assertNotEqual(release.gateway_scope(b), digest)

    def test_loaded_config_and_both_mount_reads_must_match(self):
        expected = json.dumps(gateway()).encode()
        digest = release.sha(b'file')
        with patch('release.subprocess.check_output', side_effect=[b'file', expected, expected, b'file']):
            self.assertEqual(release.live_gateway_scope(digest), release.gateway_scope(gateway()))
        for responses in [[b'other'], [b'file', expected, b'{}'], [b'file', expected, expected, b'other']]:
            with self.assertRaises(ValueError), patch('release.subprocess.check_output', side_effect=responses):
                release.live_gateway_scope(digest)

    def test_uncertain_host_and_shared_matchers_stop(self):
        for change in [{'terminal': False}, {'match': []},
                       {'match': [{'host': ['tools.lutaai.com'], 'path': ['/']}]},
                       {'match': [{'host': ['tools.lutaai.com']}, {'host': ['lutaai.com']}]}]:
            cfg = gateway(['tools.lutaai.com'])
            cfg['apps']['http']['servers']['srv0']['routes'][-1].update(change)
            with self.assertRaises(ValueError):
                release.gateway_scope(cfg)

    def test_legacy_pin_and_independent_flags_stay_strict(self):
        with patch('release.run', side_effect=['base', '']*4), \
                patch('release.config', return_value=['a','b','changed','c']), \
                patch('release.live_gateway_scope', return_value='scope'):
            pin = {'commit': 'base', 'flags': ['a','b','old','c']}
            with self.assertRaises(ValueError):
                release.check_host(None, pin)
            release.check_host(None, dict(pin, gateway_scope='scope'))
            with self.assertRaises(ValueError):
                release.check_host(None, dict(pin, gateway_scope='bad'))
            with self.assertRaises(ValueError):
                release.check_host(None, dict(pin, gateway_scope='scope', flags=['a','b','old','x']))


class Recovery(unittest.TestCase):
    def test_manual_receipt_exact_only_and_next_notice(self):
        items, receipts = fixture()
        r = receipts[0]
        t = announcement.beijing(r['slot']) + timedelta(hours=2)
        r.update(started=t.isoformat(), verified=(t+timedelta(seconds=8)).isoformat())
        with self.assertRaises(ValueError):
            announcement.validate(items, receipts[:1])
        allowed = {r['plan']: announcement.receipt_digest(r)}
        with tempfile.TemporaryDirectory() as temp:
            sent = []
            def send(payload, plan):
                sent.append((plan,payload['body']['elements'][0]['content']))
                return {'status':'accepted'}
            for count in [1,1,2,2]:
                delivery.dispatch(Path(temp),items,dict(live=count,receipts=receipts[:count]),
                                  send,lambda: t+timedelta(days=2),recoveries=allowed)
            self.assertEqual([x[0] for x in sent], ['P08','P09'])
            self.assertIn('补发', sent[0][1])
            self.assertNotIn('补发', sent[1][1])
        for key in ['image','previous','version','urls','started','verified']:
            with self.subTest(key=key), self.assertRaises(ValueError):
                announcement.validate(items, [{**r,key:'changed'}], recoveries=allowed)
