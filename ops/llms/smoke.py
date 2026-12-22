"""Offline smoke, from the website root. Requires a cached nginx:1.27-alpine image."""
import subprocess
import tempfile
import time
from pathlib import Path

import observe

IMAGE = 'nginx:1.27-alpine'


def docker(*args):
    return subprocess.check_output(['docker', *args], text=True).strip()


def exercise(folder, mode, current):
    def mount(source, target, access='ro'):
        return ['-v', f'{Path(source).resolve()}:{target}:{access}']

    config = 'ops/qa/nginx.conf' if mode == 'qa' else 'nginx.conf'
    args = ['--add-host', 'api.lutaai.com:127.0.0.1',
            *mount(folder / 'web', '/usr/share/nginx/html'),
            *mount(folder / 'nginx.conf', '/etc/nginx/nginx.conf'),
            *mount(config, '/etc/nginx/conf.d/default.conf'),
            *mount('src/lib/chineseLocale.js', '/etc/nginx/luta/chineseLocale.js')]
    if mode == 'full':
        args += ['--tmpfs', '/var/log/luta-llms:rw,size=1m']
    elif mode != 'absent':
        args += mount(folder / 'capture/inbox', '/var/log/luta-llms', 'ro' if mode == 'readonly' else 'rw')
    cid = docker('run', '-d', '--rm', '--network=none', '--pull=never', *args, IMAGE)
    before = current.read_bytes()
    try:
        def get(path='/llms.txt', agent='OAI-SearchBot', host='lutaai.com', method='GET', headers=''):
            request = (f'{method} {path} HTTP/1.1\r\nHost: {host}\r\nUser-Agent: {agent}\r\n'
                       f'Connection: close\r\n{headers}\r\n')
            return docker('exec', cid, 'sh', '-c', 'printf "%s" "$1" | nc -w 3 127.0.0.1 80',
                          '_', request)

        for _ in range(30):
            try:
                if '200 OK' in get('/healthz'):
                    break
            except subprocess.CalledProcessError:
                pass  # docker exec can succeed before Nginx starts listening.
            time.sleep(.1)
        else:
            raise RuntimeError('Nginx did not become healthy')
        if mode == 'capacity-paused':
            assert '200 OK' in get() and current.read_bytes() == before
            assert 'sutra fixture' in get('/global/zh-cn/sutras/example')
            opened = current.parent.rename(current.parent.with_name('open'))
            assert '200 OK' in get()
            assert (opened / current.name).read_bytes() == before + (
                f'GET 200 body text openai_search {cid[:12]}\n'.encode())
            print('automatic pause and recovery without container replacement ok')
            return
        if mode == 'full':
            docker('exec', cid, 'sh', '-ec',
                   'cd /var/log/luta-llms && mkdir open && touch open/$1 && chmod 622 open/$1; '
                   'dd if=/dev/zero of=fill bs=1024 count=1024 2>/dev/null || true; '
                   'set -- $(df -k . | tail -1); test "$4" = 0',
                   '_', current.name)
            assert '200 OK' in get()
            assert '200 OK' in get('/healthz')
            assert 'sutra fixture' in get('/global/zh-cn/sutras/example')
            docker('exec', cid, 'test', '!', '-s', '/var/log/luta-llms/open/' + current.name)
            print('full 1MiB tmpfs, directory / health / sutra ok, no log')
            return
        if mode == 'missing':
            result = get()
            assert '404 Not Found' in result and 'no-store' in result
            expected = ['GET 404 body text openai_search']
        else:
            result = get()
            assert '200 OK' in result and 'fixture' in result
            expected = []
        if mode == 'active':
            etag = next(x for x in result.splitlines() if x.lower().startswith('etag: '))
            assert '304 Not Modified' in get(headers='If-None-Match: ' + etag[6:] + '\r\n')
            get(method='HEAD')
            get('/llms.txt?q=private', 'ChatGPT-User')
            get(agent='Luta-TASK397-ReleaseCheck/1.0')
            get(agent='Luta-TASK397-Coverage/1.0')
            get(agent='secret-user-agent')
            for other in ('?state=private', '?x=a&LEGACY_slug=b', '?click_id=c', '/extra', '/other'):
                get('/llms.txt' + other)
            get(host='other.invalid')
            expected = ['GET 200 body text openai_search', 'GET 304 empty other openai_search',
                        'HEAD 200 empty text openai_search', 'GET 200 body text openai_user',
                        'GET 200 body text test', 'GET 200 body text probe', 'GET 200 body text unknown']
        assert current.read_bytes() == before + b''.join(
            f'{line} {cid[:12]}\n'.encode() for line in expected)
        print(mode, 'ok', len(expected))
    finally:
        docker('rm', '-f', cid)


def main():
    if not __debug__:
        raise RuntimeError('run with assertions enabled')
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        default = docker('run', '--rm', '--network=none', '--pull=never', IMAGE,
                         'cat', '/etc/nginx/nginx.conf')
        (folder / 'nginx.conf').write_text('load_module modules/ngx_http_js_module.so;\n' + default)
        web = folder / 'web'
        web.mkdir()
        web.chmod(0o755)
        page = web / 'documents/global/zh-cn/sutras/example.html'
        page.parent.mkdir(parents=True)
        page.write_text('sutra fixture')
        page.chmod(0o644)
        directory = web / 'llms.txt'
        directory.write_text('fixture')
        directory.chmod(0o644)
        # Keep the active fixture within one UTC hour on unattended CI runs.
        remaining = 3600 - time.time() % 3600
        if remaining < 90:
            time.sleep(remaining + 1)
        hour = int(time.time()) // 3600
        (folder / 'capture').mkdir()
        observe.setup(folder / 'capture', hour, None)
        current = folder / 'capture/inbox/open' / observe.name(hour)
        # This disposable mount has no production data. Only the test file is writable.
        for path in (folder / 'capture/inbox', current.parent):
            path.chmod(0o755)
        current.chmod(0o622)
        for mode in ('absent', 'active', 'active', 'readonly', 'full', 'qa', 'missing'):
            if mode == 'missing':
                directory.unlink()
            exercise(folder, mode, current)
        directory.write_text('fixture')
        directory.chmod(0o644)
        paused = current.parent.rename(current.parent.with_name('capacity-paused'))
        exercise(folder, 'capacity-paused', paused / current.name)
        current.rename(current.with_suffix('.closed'))
        exercise(folder, 'expired', current.with_suffix('.closed'))


if __name__ == '__main__':
    main()
