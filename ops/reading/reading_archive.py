"""Read the staged private delta and stream a single tagless, verified image to classic Docker."""
import gzip
import io
import json
import lzma
import re
import shutil
import subprocess

from materialize import require, sha, verified
import stored_release as stored


class Archive(stored.Replay):
    def __init__(self, store, vault, materials, index, mapping):
        self.root = store
        self.vault = vault
        self.materials = materials
        self.index = json.loads(self.read('index.json', index))['manifests']
        self.map = json.loads(self.read('layers.json', mapping))
        require(len(self.index) == 16, 'unexpected archive size')

    def read(self, name, expected):
        file = self.root/name
        require(file.is_file() and file.resolve() == file, 'unexpected archive path')
        raw = file.read_bytes()
        require(sha(raw) == expected, 'changed archive')
        return raw

    def piece(self, step):
        _, key, size = step
        ref = self.map['used'][key]
        require(re.fullmatch('[0-9a-f]{64}', key), 'invalid piece')
        if ref == ['vault']:
            file = self.vault/key
            require(file.resolve() == file and file.is_file(), 'unexpected vault path')
            raw = gzip.decompress(file.read_bytes())
        else:
            kind, material, start, length = ref
            require(kind == 'material' and size == length and start >= 0
                    and re.fullmatch('[0-9a-f]{64}', material), 'invalid source')
            file = self.materials/material
            require(file.is_file() and file.resolve() == file, 'unexpected source path')
            with file.open('rb') as stream:
                stream.seek(start)
                raw = stream.read(length)
        require(len(raw) == size and sha(raw) == key, 'changed archive piece')
        return raw

    def blob(self, desc):
        key = stored.check_id(desc['digest'])[7:]
        layer = self.map['layers'].get(key)
        if key in self.map['pages']:
            start, size = self.map['pages'][key]
            packed = self.read('pages.xz', self.map['pageStream'])
            with lzma.open(io.BytesIO(packed)) as stream:
                stream.seek(start)
                raw = stream.read(size)
            require(len(raw) == size, 'truncated web layer')
            result = io.BytesIO()
            with gzip.GzipFile(fileobj=result, mode='wb', filename='', mtime=0, compresslevel=2) as f:
                f.write(raw)
            data = result.getvalue()
            require(len(data) == desc['size'] and sha(data) == key, 'web layer mismatch')
            return data
        if not layer:
            return stored.verified(self.root/key, desc['digest'], desc['size'])
        source = io.BytesIO(lzma.decompress(self.read(key+'.xz', layer['hash'])))
        result = io.BytesIO()
        with gzip.GzipFile(fileobj=result, mode='wb', filename='', mtime=0, compresslevel=2) as f:
            for step in layer['steps']:
                require(step[0] in ('lit', 'piece'), 'invalid layer reference')
                raw = source.read(step[1]) if step[0] == 'lit' else self.piece(step)
                require(len(raw) == step[-1], 'truncated layer')
                f.write(raw)
        data = result.getvalue()
        require(not source.read(1) and len(data) == desc['size'] and sha(data) == key, 'wrong restored layer')
        return data


class Engine:
    def __init__(self, root):
        self.root = root

    def guard(self):
        require(not (self.root/'hold').exists() and shutil.disk_usage(self.root).free > 3 * 1024**3,
                'low disk or hold')
        require(subprocess.check_output(['docker', 'info', '--format', '{{.ServerVersion}} {{.Driver}} {{.Architecture}}'],
                                        timeout=30, text=True).strip() == '28.3.3 overlay2 x86_64', 'platform changed')

    def inspect(self, image):
        p = subprocess.run(['docker','image','inspect', image], capture_output=True, timeout=30)
        if p.returncode and (b'No such image' in p.stderr or b'No such object' in p.stderr):
            return None
        p.check_returncode()
        return json.loads(p.stdout)[0]

    def receive(self, replay, number, image):
        with subprocess.Popen(['docker','load','--quiet'], stdin=subprocess.PIPE,
                              stdout=subprocess.DEVNULL) as proc:
            try:
                replay.stream(number, image, proc.stdin)
                proc.stdin.close()
                require(proc.wait(timeout=240) == 0, 'image load failed')
            except BaseException:
                proc.kill()
                raise

    def bind(self, image, tag):
        subprocess.run(['docker','tag',image,tag], check=True, timeout=30)


def open_archive(root, pin, directory):
    return Archive(root/'reading-delta', root.parent/'luta-req017-history/vault/chunks', directory,
                   pin['archive']['index'], pin['archive']['mapping'])


def stage(host, count, directory, probe):
    replay = open_archive(host.root, host.pin, directory)
    return stored.prepare(host, count, replay, Engine(host.root), probe)
