"""Content-addressed OSS/CDN media externalization for official website readings.

Eliminates MP3/XML/cover duplication across Docker images and host releases by
storing immutable reading media in the shared public OSS bucket (`luta-public`)
behind `https://static.lutaai.co` (Cloudflare CDN + Range 206 + immutable cache).
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import re
import urllib.request
from pathlib import Path
from typing import Any

CDN_BASE_URL = 'https://static.lutaai.co'
OBJECT_PREFIX = 'website-reading'
ALLOWED_CONTENT_TYPES = {
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.xml': 'application/xml; charset=utf-8',
}
LOCAL_ASSET_RE = re.compile(r'^/reading-(media|sources)/[\w.-]+(\.(?:mp3|png|jpg|xml))$')
EXTERNAL_ASSET_RE = re.compile(
    r'^https://static\.lutaai\.co/website-reading/(media|sources)/([a-f0-9]{64})(\.(?:mp3|png|jpg|xml))$'
)
SHA256_RE = re.compile(r'^[a-f0-9]{64}$')
IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable'


def require(condition: Any, message: str) -> None:
    if not condition:
        raise ValueError(message)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def is_external_asset(asset: str) -> bool:
    return isinstance(asset, str) and asset.startswith(('http://', 'https://'))


def asset_kind_and_ext(local_path: str) -> tuple[str, str]:
    match = LOCAL_ASSET_RE.fullmatch(local_path or '')
    require(match is not None, f'unsupported local reading asset path: {local_path}')
    return match.group(1), match.group(2)


def canonical_key(local_path: str, digest_hex: str) -> str:
    require(SHA256_RE.fullmatch(digest_hex or '') is not None, f'invalid sha256 digest: {digest_hex}')
    kind, ext = asset_kind_and_ext(local_path)
    return f'{OBJECT_PREFIX}/{kind}/{digest_hex}{ext}'


def canonical_cdn_url(local_path: str, digest_hex: str, *, base_url: str = CDN_BASE_URL) -> str:
    require(base_url.rstrip('/') == CDN_BASE_URL, f'unsupported CDN base URL: {base_url}')
    return f'{CDN_BASE_URL}/{canonical_key(local_path, digest_hex)}'


def validate_external_url(url: str, expected_digest: str) -> tuple[str, str]:
    require(SHA256_RE.fullmatch(expected_digest or '') is not None, f'invalid expected digest: {expected_digest}')
    require(isinstance(url, str) and 'aliyuncs.com' not in url.lower(),
            f'raw Aliyun OSS domain forces attachment downloads; use {CDN_BASE_URL}: {url}')
    match = EXTERNAL_ASSET_RE.fullmatch(url)
    require(match is not None, f'external asset must be content-addressed under {CDN_BASE_URL}/{OBJECT_PREFIX}/: {url}')
    kind, embedded_digest, ext = match.groups()
    require(embedded_digest == expected_digest,
            f'external asset URL digest mismatch: url={embedded_digest} expected={expected_digest}')
    return kind, ext


def rewrite_edition_media(
    book_summary: dict[str, Any],
    book_data: dict[str, Any],
    baselines: dict[str, Any],
    url_map: dict[str, str],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Return rewritten copies of book summary, book payload and route baselines."""
    summary = copy.deepcopy(book_summary)
    payload = copy.deepcopy(book_data)
    routes = copy.deepcopy(baselines)

    def remap(value: Any) -> Any:
        return url_map.get(value, value) if isinstance(value, str) else value

    if 'sourceDownload' in summary:
        summary['sourceDownload'] = remap(summary['sourceDownload'])
    for part in summary.get('sourceParts') or []:
        if 'sourceDownload' in part:
            part['sourceDownload'] = remap(part['sourceDownload'])
    resources = summary.get('resources') or {}
    for key in ('catalog', 'titleCover'):
        section = resources.get(key)
        if isinstance(section, dict) and 'cover' in section:
            section['cover'] = remap(section['cover'])
    localized = summary.get('localized') or {}
    for loc_entry in localized.values():
        if isinstance(loc_entry, dict):
            if 'sourceDownload' in loc_entry:
                loc_entry['sourceDownload'] = remap(loc_entry['sourceDownload'])
            loc_res = loc_entry.get('resources') or {}
            for key in ('catalog', 'titleCover'):
                section = loc_res.get(key)
                if isinstance(section, dict) and 'cover' in section:
                    section['cover'] = remap(section['cover'])

    audio = payload.get('audio')
    if isinstance(audio, dict) and 'src' in audio:
        audio['src'] = remap(audio['src'])

    for route_spec in routes.values():
        assets = route_spec.get('assets')
        if not isinstance(assets, dict):
            continue
        rewritten_assets: dict[str, str] = {}
        for asset_path, asset_digest in assets.items():
            target = remap(asset_path)
            if is_external_asset(target):
                validate_external_url(target, asset_digest)
            rewritten_assets[target] = asset_digest
        route_spec['assets'] = rewritten_assets

    return summary, payload, routes


def upload_blob(bucket: Any, key: str, data: bytes, content_type: str) -> dict[str, Any]:
    """Idempotently upload an immutable content-addressed media blob to OSS."""
    require(key.startswith(f'{OBJECT_PREFIX}/'), f'unexpected OSS key prefix: {key}')
    if bucket.object_exists(key):
        head = bucket.head_object(key)
        if getattr(head, 'content_length', None) == len(data):
            validate_external_url(f'{CDN_BASE_URL}/{key}', sha256_bytes(data))
            require(bucket.get_object(key).read() == data,
                    'existing OSS content mismatch')
            return {'key': key, 'status': 'exists', 'bytes': len(data)}
        raise ValueError(f'existing OSS object size mismatch for immutable key: {key}')
    validate_external_url(f'{CDN_BASE_URL}/{key}', sha256_bytes(data))
    headers = {
        'x-oss-forbid-overwrite': 'true',
        'Content-Type': content_type,
        'Cache-Control': IMMUTABLE_CACHE_CONTROL,
    }
    bucket.put_object(key, data, headers=headers)
    return {'key': key, 'status': 'uploaded', 'bytes': len(data)}


def verify_cdn_asset(
    url: str,
    expected_digest: str,
    *,
    full_download: bool = False,
    capture_seek: bool = False,
    timeout: int = 20,
    opener: Any = None,
) -> dict[str, Any]:
    """Verify a public CDN reading asset returns 200, inline headers and Range support."""
    _, ext = validate_external_url(url, expected_digest)
    method = 'GET' if full_download else 'HEAD'
    req = urllib.request.Request(url, method=method, headers={'User-Agent': 'Luta-ReadingMediaCheck/1.0'})
    open_fn = opener or urllib.request.urlopen
    with open_fn(req, timeout=timeout) as resp:
        status = getattr(resp, 'status', None) or resp.getcode()
        require(status == 200, f'unexpected HTTP status {status} for {url}')
        headers = {k.lower(): v for k, v in resp.headers.items()}
        disposition = headers.get('content-disposition', '')
        require('attachment' not in disposition.lower(),
                f'CDN asset must not force attachment download: {url} ({disposition})')
        if ext == '.mp3':
            require('bytes' in headers.get('accept-ranges', '').lower(),
                    f'MP3 asset must advertise Accept-Ranges: bytes: {url}')
        content_length = int(headers['content-length']) if 'content-length' in headers else None
        if full_download:
            body = resp.read()
            actual = sha256_bytes(body)
            require(actual == expected_digest, f'CDN SHA-256 mismatch for {url}: got {actual}')
            content_length = len(body)
        result = {
            'url': url,
            'status': status,
            'content_type': headers.get('content-type', ''),
            'cache_control': headers.get('cache-control', ''),
            'accept_ranges': headers.get('accept-ranges', ''),
            'bytes': content_length,
            'sha256_verified': full_download,
        }
        if full_download and capture_seek and ext == '.mp3':
            first = len(body) // 2
            result['seek_bytes'] = body[first:first + 256]
        return result


def verify_playable(url: str, expected_digest: str, *, opener: Any = None) -> dict[str, Any]:
    """Probe the actual transport, including a nonzero MP3 seek, before promotion."""
    receipt = verify_cdn_asset(url, expected_digest, full_download=True, capture_seek=True, opener=opener)
    if url.endswith('.mp3'):
        length = receipt['bytes']
        first = length // 2
        last = min(first + 255, length - 1)
        req = urllib.request.Request(url, headers={'User-Agent': 'Luta-ReadingMediaCheck/1.0',
                                                   'Range': f'bytes={first}-{last}'})
        with (opener or urllib.request.urlopen)(req, timeout=20) as response:
            headers = {k.lower(): v for k, v in response.headers.items()}
            require(response.status == 206
                    and headers.get('content-range') == f'bytes {first}-{last}/{length}'
                    and 'attachment' not in headers.get('content-disposition', '').lower()
                    and first > 0 and response.read(257) == receipt.pop('seek_bytes'),
                    'invalid partial MP3 response')
            receipt['range'] = 206
    return receipt


def collect_bundle_assets(bundle_dir: Path) -> list[dict[str, Any]]:
    """Collect unique local media/source blobs from an approved reading bundle."""
    manifest = json.loads((bundle_dir / 'manifest.json').read_bytes())
    assets: dict[str, dict[str, Any]] = {}
    for item in manifest.get('items', []):
        for spec in (item.get('baselines') or {}).values():
            for asset_path, asset_digest in (spec.get('assets') or {}).items():
                if is_external_asset(asset_path):
                    continue
                key = canonical_key(asset_path, asset_digest)
                if key in assets:
                    continue
                blob_path = bundle_dir / asset_digest
                require(blob_path.is_file() and not blob_path.is_symlink(), f'missing bundle blob: {asset_digest}')
                _, ext = asset_kind_and_ext(asset_path)
                assets[key] = {
                    'local_path': asset_path,
                    'sha256': asset_digest,
                    'key': key,
                    'cdn_url': canonical_cdn_url(asset_path, asset_digest),
                    'content_type': ALLOWED_CONTENT_TYPES[ext],
                    'blob_path': str(blob_path),
                    'bytes': blob_path.stat().st_size,
                }
    return sorted(assets.values(), key=lambda x: x['key'])


def _open_oss_bucket() -> Any:
    import oss2  # type: ignore[import-not-found]

    access_key = os.environ.get('OSS_ACCESS_KEY_ID', '').strip()
    access_secret = os.environ.get('OSS_ACCESS_KEY_SECRET', '').strip()
    bucket_name = os.environ.get('PU_BUCKET_NAME', 'luta-public').strip()
    endpoint = os.environ.get('PU_OSS_ENDPOINT', 'https://oss-cn-beijing.aliyuncs.com').strip()
    require(access_key and access_secret, 'OSS_ACCESS_KEY_ID and OSS_ACCESS_KEY_SECRET must be set')
    auth = oss2.Auth(access_key, access_secret)
    return oss2.Bucket(auth, endpoint, bucket_name)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='cmd', required=True)

    plan_p = sub.add_parser('plan', help='List content-addressed OSS targets for a bundle or public directory')
    plan_p.add_argument('--bundle', type=Path, required=True)

    upload_p = sub.add_parser('upload', help='Idempotently upload bundle assets to luta-public OSS')
    upload_p.add_argument('--bundle', type=Path, required=True)
    upload_p.add_argument('--verify-cdn', action='store_true')

    verify_p = sub.add_parser('verify', help='Verify CDN reachability for externalized assets')
    verify_p.add_argument('--bundle', type=Path, required=True)
    verify_p.add_argument('--full', action='store_true')

    args = parser.parse_args(argv)
    items = collect_bundle_assets(args.bundle)
    if args.cmd == 'plan':
        print(json.dumps({
            'count': len(items),
            'total_bytes': sum(i['bytes'] for i in items),
            'items': items,
        }, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == 'upload':
        bucket = _open_oss_bucket()
        receipts = []
        for item in items:
            raw = Path(item['blob_path']).read_bytes()
            require(sha256_bytes(raw) == item['sha256'], f'blob hash drift: {item["blob_path"]}')
            res = upload_blob(bucket, item['key'], raw, item['content_type'])
            if args.verify_cdn:
                res['cdn'] = verify_cdn_asset(item['cdn_url'], item['sha256'])
            receipts.append(res)
        print(json.dumps({'count': len(receipts), 'receipts': receipts}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == 'verify':
        results = [verify_cdn_asset(i['cdn_url'], i['sha256'], full_download=args.full) for i in items]
        print(json.dumps({'count': len(results), 'verified': results}, indent=2, ensure_ascii=False))
        return 0
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
