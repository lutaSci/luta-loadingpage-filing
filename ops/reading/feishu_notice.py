"""Feishu custom bot. Use a new connection and never follow redirects."""
import base64
import hashlib
import hmac
import json
import re
import time
from http.client import HTTPSConnection
from pathlib import Path

from delivery import process
from materialize import require
from release import load


def signed_card(payload, secret, timestamp):
    key = f'{timestamp}\n{secret}'.encode()
    signature = base64.b64encode(hmac.new(key, b'', hashlib.sha256).digest()).decode()
    return json.dumps(dict(timestamp=str(timestamp), sign=signature, msg_type='interactive', card=payload),
                      ensure_ascii=False, separators=(',', ':')).encode()


def post(bot, payload):
    match = re.fullmatch(r'https://open\.feishu\.cn(/open-apis/bot/v2/hook/[a-f0-9-]{36})', bot['hook'])
    require(match and bot['secret'], 'invalid bot configuration')
    for attempt, delay in enumerate((0, 30, 60, 180), start=1):
        if delay:
            time.sleep(delay)
        conn = HTTPSConnection('open.feishu.cn', timeout=10)
        try:
            try:
                conn.connect()
            except OSError:
                result = dict(status='failed', attempts=attempt)
                continue  # No request bytes sent.
            body = signed_card(payload, bot['secret'], int(time.time()))
            require(len(body) < 20000, 'oversize notification')
            conn.request('POST', match.group(1), body, {'Content-Type': 'application/json'})
            response = conn.getresponse()
            if response.status == 429:
                result = dict(status='rejected', http=429, attempts=attempt)
                continue
            if response.status != 200:
                return dict(status='unknown', http=response.status, attempts=attempt)
            data = json.loads(response.read(65536))
            code = data.get('code', data.get('StatusCode'))
            require(type(code) is int, 'unrecognized response')
            result = dict(status='accepted' if code == 0 else 'rejected', code=code, attempts=attempt)
            if code not in (11232, 99991400, 99991401):
                return result
        finally:
            conn.close()
    return result


if __name__ == '__main__':
    config = load(Path('/etc/luta-reading-notice/bot.json'))
    process(Path('/var/lib/luta-reading-notice'), lambda payload, plan: post(config, payload))
