"""First-use OSS supply under release.tick's existing exclusive release.lock."""
import json
import os
import re
from datetime import datetime, timedelta
from urllib.error import HTTPError, URLError

import release
from materialize import approved_dir, require, sha, verified
from media_oss import (ALLOWED_CONTENT_TYPES, CDN_BASE_URL, IMMUTABLE_CACHE_CONTROL,
                       OBJECT_PREFIX, canonical_cdn_url, validate_external_url, verify_playable)

BUCKET = 'luta-public'
MAX_CHECKS = 5


def validate_inventory(host):
    """A batch cannot move an object to an earlier slot or omit an approved asset."""
    seen = set(host.entries[0]['newMedia'])
    for entry, row in zip(host.entries[1:], host.items[host.start:]):
        assets = {canonical_cdn_url(path, digest): digest for baseline in row['baselines'].values()
                  for path, digest in baseline['assets'].items()}
        require(entry['newMedia'] == {url: digest for url, digest in assets.items() if url not in seen},
                'wrong first-use media')
        seen.update(assets)


def permit(host, at):
    directory = host.root / 'media-permits'
    digest = host.pin['mediaPermit']
    require(directory.resolve() == directory and re.fullmatch('[a-f0-9]{64}', digest),
            'unsafe media permit')
    for path in (directory, directory / digest):
        info = path.lstat()
        require(info.st_uid == os.geteuid() and not info.st_mode & 0o077, 'unsafe media permit permissions')
    grant = json.loads(verified(directory, digest))
    require(grant['scope'] == 'oss-versioned-v1' and grant['status'] == 'approved'
            and grant['content'] == host.pin['content'] and grant['bucket'] == BUCKET
            and grant['prefix'] == OBJECT_PREFIX + '/' and re.fullmatch('[A-Za-z0-9-]{1,64}', grant['role'])
            and datetime.fromisoformat(grant['issued']) <= at < datetime.fromisoformat(grant['expires']),
            'invalid media grant')
    # A local lock cannot rule out another writer to a versioned bucket.
    # The approved record must bind the operator's independent cloud policy check.
    require(verified(directory, grant['exclusiveWriterEvidence']), 'missing writer evidence')
    return grant


def open_bucket(role):
    import oss2
    from alibabacloud_credentials.client import Client
    from alibabacloud_credentials.models import Config

    credentials = Client(Config(type='ecs_ram_role', role_name=role, disable_imds_v1=True,
                                enable_imds_v2=True)).get_credential()
    require(credentials.security_token, 'missing role session')
    auth = oss2.StsAuth(credentials.access_key_id, credentials.access_key_secret,
                        credentials.security_token, auth_version=oss2.AUTH_VERSION_4)
    session = oss2.Session()
    session.session.max_redirects = 0
    session.session.trust_env = False
    return oss2.Bucket(auth, 'https://oss-cn-beijing.aliyuncs.com', BUCKET,
                       region='cn-beijing', connect_timeout=20, session=session)


def remote_version(bucket, key):
    result = bucket.list_object_versions(prefix=key, max_keys=2)
    require(not result.is_truncated and not result.delete_marker and len(result.versions) <= 1,
            'ambiguous OSS history')
    if not result.versions:
        return None
    item = result.versions[0]
    require(item.key == key and item.is_latest and item.versionid and item.versionid != 'null',
            'unverified OSS version')
    return item.versionid


def persist(path, record):
    release.save(path, record)
    fd = os.open(path.parent, os.O_DIRECTORY | os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def supply(bucket, url, digest, path, record, source, guard):
    key = url.removeprefix(CDN_BASE_URL + '/')
    _, ext = validate_external_url(url, digest)
    objects = record['objects']
    prior = objects.get(key)
    version = remote_version(bucket, key)
    if prior is not None:
        # Even if the process died before the request left, never blindly repeat it.
        require(version and prior.get('version', version) == version, 'unresolved media write')
    if not version:
        objects[key] = {'intent': True}
        persist(path, record)
        data = verified(source, digest)
        guard()
        # For a versioned bucket forbid-overwrite alone has no effect. Exclusive
        # access is a prerequisite and the history must still be empty here.
        require(remote_version(bucket, key) is None, 'concurrent media writer')
        guard()
        result = bucket.put_object(key, data, headers={
            'Content-Type': ALLOWED_CONTENT_TYPES[ext], 'Cache-Control': IMMUTABLE_CACHE_CONTROL,
            'x-oss-forbid-overwrite': 'true',
        })
        version = result.versionid
        require(version and version != 'null' and remote_version(bucket, key) == version,
                'unexpected write version')
    obj = bucket.get_object(key)
    require(obj.versionid == version and sha(obj.read()) == digest, 'wrong OSS content')
    objects[key] = {'version': version, 'intent': objects.get(key, {}).get('intent', False)}
    persist(path, record)
    guard()
    result = verify_playable(url, digest)
    require('immutable' in {v.strip() for v in result['cache_control'].lower().split(',')} and
            result['content_type'].split(';')[0].lower() == ALLOWED_CONTENT_TYPES[ext].split(';')[0],
            'invalid CDN metadata')
    require(remote_version(bucket, key) == version, 'OSS version changed during verification')
    objects[key].update(bytes=result['bytes'], sha256=digest, range=result.get('range'))
    persist(path, record)


def journal(host, entry):
    return host.root / ('media-' + host.pin['content'] + '-' + entry['plan'] + '.json')


def verify_proof(host, count, proof):
    entry = host.entry(count)
    path = journal(host, entry)
    require(path.is_file() and not path.is_symlink(), 'missing media proof')
    raw = path.read_bytes()
    record = json.loads(raw)
    require(proof == dict(plan=entry['plan'], digest=sha(raw))
            and record.get('verified') and record['plan'] == entry['plan']
            and record['content'] == host.pin['content'] and record['permit'] == host.pin['mediaPermit']
            and not record.get('blocked') and not record.get('error')
            and {CDN_BASE_URL + '/' + key: value['sha256'] for key, value in record['objects'].items()}
            == entry['newMedia'], 'invalid media proof')


def ensure_media(host, count, clock):
    """Only called after preparation, before writing a page switch intent."""
    root = host.root
    entry = host.entry(count)
    due = datetime.fromisoformat(entry['slot'])
    plan = entry['plan']
    path = journal(host, entry)
    require(not path.is_symlink(), 'unsafe media proof')
    binding = dict(plan=plan, content=host.pin['content'], permit=host.pin['mediaPermit'])

    def guard():
        require(release.load(root / 'install.json') == host.pin and host.check() == host.version(count - 1),
                'media live state changed')
        at = clock()
        require(due <= at < due + timedelta(minutes=30) and not (root / 'hold').exists(),
                'media outside slot or held')
        return permit(host, at)

    grant = guard()
    record = release.load(path) if path.exists() else dict(**binding, checks=0, objects={})
    require(all(record[k] == v for k, v in binding.items()) and not record.get('blocked')
            and record['checks'] < MAX_CHECKS, 'media requires reconciliation')
    record.pop('verified', None)
    record['checks'] += 1
    persist(path, record)
    try:
        source = approved_dir(root, host.pin)
        require(source.resolve() == source, 'unsafe media source')
        for digest in entry['newMedia'].values():
            verified(source, digest)
        bucket = open_bucket(grant['role'])
        require(bucket.bucket_name == BUCKET and bucket.get_bucket_versioning().status == 'Enabled',
                'unexpected media bucket')
        for url, digest in entry['newMedia'].items():
            guard()
            supply(bucket, url, digest, path, record, source, guard)
        for key, item in record['objects'].items():
            require(remote_version(bucket, key) == item['version'], 'media changed during batch')
        guard()
    except Exception as exc:
        # Service, SDK and credential errors may contain sensitive request details.
        status = getattr(exc, 'status', None)
        retry = (isinstance(exc, (TimeoutError, ConnectionError))
                 or isinstance(exc, URLError) and not isinstance(exc, HTTPError)
                 or status in (404, 408, 429, 500, 502, 503, 504)
                 or type(exc).__name__ == 'RequestError')
        record['blocked'] = not retry or record['checks'] >= MAX_CHECKS
        record['error'] = type(exc).__name__
        persist(path, record)
        if record['blocked']:
            raise RuntimeError('media requires reconciliation: ' + plan) from None
        raise RuntimeError('media pending verification: ' + plan) from None
    record.pop('error', None)
    record['verified'] = clock().isoformat()
    persist(path, record)
    return dict(plan=plan, digest=sha(path.read_bytes()))
