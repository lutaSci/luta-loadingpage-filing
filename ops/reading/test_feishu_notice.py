import json
import unittest
from unittest.mock import patch, Mock

from feishu_notice import post, signed_card

BOT = dict(hook='https://open.feishu.cn/open-apis/bot/v2/hook/' + 'a'*36, secret='fixture')


class Webhook(unittest.TestCase):
    def test_signature(self):
        result = json.loads(signed_card({'body': {}}, 'fixture', 1700000000))
        self.assertEqual(result['sign'], 'qT3W992ndd1owN4JTL06fR3subaTXfs9Wdun1fU46tw=')
        self.assertEqual(result['msg_type'], 'interactive')

    @patch('feishu_notice.HTTPSConnection')
    def test_strict_destination_and_ack(self, client):
        with self.assertRaises(ValueError):
            post({**BOT, 'hook': BOT['hook'].replace('.cn', '.cn.example')}, {})
        client.assert_not_called()
        response = client.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b'{"code":0}'
        self.assertEqual(post(BOT, {})['status'], 'accepted')
        response.read.return_value = b'{"code":19021}'
        self.assertEqual(post(BOT, {})['status'], 'rejected')
        response.status = 503
        self.assertEqual(post(BOT, {})['status'], 'unknown')
        self.assertEqual(client.return_value.request.call_count, 3)

    @patch('feishu_notice.time.sleep')
    @patch('feishu_notice.HTTPSConnection')
    def test_retry_connection_only(self, client, sleep):
        first, second = Mock(), Mock()
        client.side_effect = [first, second]
        first.connect.side_effect = OSError()
        second.getresponse.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            post(BOT, {})
        first.request.assert_not_called()
        second.request.assert_called_once()
