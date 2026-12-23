"""Atomic incremental content publisher for decoupled official website readings.

Separates the website program container from published sutra content:
- Per-sutra book JSON lives once in `/var/lib/luta-web-content/editions/<slug>/<sha256>/`.
- Releases live in `/var/lib/luta-web-content/releases/<rev>/` (hardlinking immutable
  book JSONs, zero audio/XML duplication, zero Docker rebuilds).
- Promotion and rollback are POSIX-atomic relative symlink swaps of `current` inside
  the mounted content-store parent directory (`/usr/share/nginx/content-store`).
- Bounded retention automatically removes older releases beyond `keep_releases`.
"""
from __future__ import annotations

import argparse
import contextlib
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from media_oss import is_external_asset, require, validate_external_url, verify_cdn_asset

BEIJING = timezone(timedelta(hours=8))
SLUG_RE = re.compile(r'^[a-z0-9-]+$')
REV_RE = re.compile(r'^[a-zA-Z0-9._-]{4,80}$')
SHA256_RE = re.compile(r'^[a-f0-9]{64}$')
DEFAULT_KEEP_RELEASES = 5


def now_iso() -> str:
    return datetime.now(BEIJING).isoformat(timespec='seconds')


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def save_json_atomic(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + f'.tmp.{os.getpid()}')
    with tmp.open('w', encoding='utf-8') as out:
        json.dump(payload, out, indent=2, ensure_ascii=False)
        out.write('\n')
        out.flush()
        os.fsync(out.fileno())
    os.replace(tmp, path)


@contextlib.contextmanager
def store_lock(content_store: Path, *, scheduled: bool = False) -> Iterator[None]:
    content_store.mkdir(parents=True, exist_ok=True)
    lock_file = content_store / 'publish.lock'
    with lock_file.open('a', encoding='utf-8') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            require((content_store / "scheduled").exists() == scheduled, "wrong scheduled store mode")
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def atomic_switch_current(content_store: Path, release_id: str) -> str:
    """Atomically switch `<content_store>/current` to relative `releases/<release_id>`."""
    require(REV_RE.fullmatch(release_id) is not None, f'invalid release id: {release_id}')
    release_dir = content_store / 'releases' / release_id
    require(release_dir.is_dir() and not release_dir.is_symlink(), f'missing release directory: {release_dir}')
    rel_target = f'releases/{release_id}'
    tmp_link = content_store / f'.current.tmp.{os.getpid()}.{time.time_ns()}'
    os.symlink(rel_target, tmp_link)
    try:
        os.replace(tmp_link, content_store / 'current')
    except BaseException:
        if tmp_link.is_symlink():
            tmp_link.unlink()
        raise
    return rel_target


def prune_old_releases(
    content_store: Path,
    keep_releases: int = DEFAULT_KEEP_RELEASES,
    protected_ids: set[str] | None = None,
) -> list[str]:
    """Delete release directories older than the newest `keep_releases` while protecting live/previous."""
    require(keep_releases >= 2, 'keep_releases must be at least 2 (current + rollback)')
    releases_root = content_store / 'releases'
    if not releases_root.is_dir():
        return []
    protected = set(protected_ids or ())
    current_link = content_store / 'current'
    if current_link.is_symlink():
        target = os.readlink(current_link)
        if target.startswith('releases/'):
            protected.add(target.split('/', 1)[1])

    entries = [
        p for p in releases_root.iterdir()
        if p.is_dir() and not p.is_symlink() and not p.name.endswith('.staging')
    ]
    ordered = sorted(entries, key=lambda p: (p.stat().st_mtime_ns, p.name), reverse=True)
    protected.update(p.name for p in ordered[:keep_releases])

    removed: list[str] = []
    for candidate in ordered:
        if candidate.name in protected:
            continue
        shutil.rmtree(candidate)
        removed.append(candidate.name)
    return removed


def verify_catalog_external_media(
    catalog: list[dict[str, Any]],
    books_dir: Path,
    *,
    require_external: bool = False,
    verify_remote: bool = False,
    opener: Any = None,
) -> list[dict[str, Any]]:
    """Validate media URLs across catalog and book payloads (and optionally probe CDN)."""
    checked: dict[str, dict[str, Any]] = {}

    def check_url(url: Any, label: str) -> None:
        if not url:
            return
        require(isinstance(url, str), f'{label}: invalid asset URL')
        if not is_external_asset(url):
            require(not require_external, f'{label}: local asset forbidden under external-media policy: {url}')
            return
        if url in checked:
            return
        match = re.search(r'([a-f0-9]{64})\.[a-z0-9]+$', url)
        require(match is not None, f'{label}: missing content hash in external URL: {url}')
        digest = match.group(1)
        validate_external_url(url, digest)
        info: dict[str, Any] = {'url': url, 'sha256': digest, 'remote_verified': False}
        if verify_remote:
            info = verify_cdn_asset(url, digest, full_download=False, opener=opener)
            info['remote_verified'] = True
        checked[url] = info

    for entry in catalog:
        slug = entry.get('pageId', '')
        require(SLUG_RE.fullmatch(slug) is not None, f'invalid catalog slug: {slug}')
        check_url(entry.get('sourceDownload'), f'{slug}:sourceDownload')
        for part in entry.get('sourceParts') or []:
            check_url(part.get('sourceDownload'), f'{slug}:sourcePart')
        res = entry.get('resources') or {}
        for section in ('catalog', 'titleCover'):
            if isinstance(res.get(section), dict):
                check_url(res[section].get('cover'), f'{slug}:{section}.cover')
        book_file = books_dir / f'{slug}.json'
        require(book_file.is_file(), f'missing book json: {book_file}')
        payload = json.loads(book_file.read_bytes())
        audio = payload.get('audio')
        if isinstance(audio, dict):
            check_url(audio.get('src'), f'{slug}:audio.src')
            if audio.get('sha256') and is_external_asset(audio.get('src', '')):
                validate_external_url(audio['src'], audio['sha256'])
    return list(checked.values())


def verify_staged_release(release_dir: Path, expected_catalog_count: int, *, llms: bool = True) -> None:
    """Sanity-check a staged content release before switching `current`."""
    required_files = [
        'index.html',
        'root-zh-tw.html',
        'root-zh-cn.html',
        'global/zh-tw.html',
        'global/zh-cn.html',
        'documents/global/zh-tw/sutras.html',
        'documents/global/zh-cn/sutras.html',
        'reading-data/catalog.json',
        'sitemap.xml',
        '.well-known/ard.json',
    ]
    if llms:
        required_files.append('llms.txt')
    for rel in required_files:
        p = release_dir / rel
        require(p.is_file() and p.stat().st_size > 0, f'missing or empty release artifact: {rel}')
    catalog = json.loads((release_dir / 'reading-data' / 'catalog.json').read_bytes())
    require(len(catalog) == expected_catalog_count, 'staged catalog count mismatch')
    sitemap = (release_dir / 'sitemap.xml').read_text(encoding='utf-8')
    # Heart Sutra + catalog entries, both locales, plus both library pages.
    expected_sutra_locs = 2 * (1 + expected_catalog_count) + 2
    require(sitemap.count('/sutras') == expected_sutra_locs,
            f'unexpected sitemap /sutras count: got {sitemap.count("/sutras")} expected {expected_sutra_locs}')
    for entry in catalog:
        slug = entry['pageId']
        require((release_dir / 'reading-data' / 'books' / f'{slug}.json').is_file(), f'missing book data: {slug}')
        for locale in ('zh-tw', 'zh-cn'):
            html_file = release_dir / 'documents' / 'global' / locale / 'sutras' / f'{slug}.html'
            require(html_file.is_file() and html_file.stat().st_size > 0, f'missing html: {html_file}')
    # Ensure no media blobs accidentally landed inside content release tree.
    for forbidden_dir in ('reading-media', 'reading-sources'):
        require(not (release_dir / forbidden_dir).exists(),
                f'media directory must not be duplicated into content release: {forbidden_dir}')


def load_state(content_store: Path) -> dict[str, Any]:
    state_file = content_store / 'state.json'
    if not state_file.is_file():
        return {'current': None, 'previous': None, 'history': []}
    return json.loads(state_file.read_bytes())


def publish_release(
    *,
    repo_root: Path,
    program_dir: Path,
    content_store: Path,
    catalog_path: Path,
    books_dir: Path,
    release_id: str | None = None,
    keep_releases: int = DEFAULT_KEEP_RELEASES,
    require_external_media: bool = False,
    verify_remote_media: bool = False,
    fetch_cards: bool = False,
    llms: bool = True,
    node_bin: str = 'node',
    opener: Any = None,
) -> dict[str, Any]:
    """Incrementally render, verify, atomically publish and prune content releases."""
    with store_lock(content_store):
        catalog_bytes = catalog_path.read_bytes()
        catalog = json.loads(catalog_bytes)
        require(isinstance(catalog, list), 'catalog must be a JSON array')
        media_receipts = verify_catalog_external_media(
            catalog,
            books_dir,
            require_external=require_external_media,
            verify_remote=verify_remote_media,
            opener=opener,
        )
        rev = release_id or f'r-{datetime.now(BEIJING).strftime("%Y%m%dT%H%M%S")}-{sha256_bytes(catalog_bytes)[:8]}'
        require(REV_RE.fullmatch(rev) is not None, f'invalid release_id: {rev}')
        releases_root = content_store / 'releases'
        releases_root.mkdir(parents=True, exist_ok=True)
        final_dir = releases_root / rev
        require(not final_dir.exists(), f'release already exists: {rev}')
        staging_dir = releases_root / f'{rev}.staging'
        if staging_dir.exists():
            shutil.rmtree(staging_dir)

        editions_store = content_store / 'editions'
        editions_store.mkdir(parents=True, exist_ok=True)
        renderer = repo_root / 'scripts' / 'incremental-reading.mjs'
        cmd = [
            node_bin,
            str(renderer),
            '--program-dir', str(program_dir),
            '--catalog', str(catalog_path),
            '--books-dir', str(books_dir),
            '--editions-store', str(editions_store),
            '--out-release', str(staging_dir),
        ]
        if fetch_cards:
            cmd.append('--fetch-cards')
        if not llms:
            cmd.append('--no-llms')
        if require_external_media:
            cmd.append('--require-external-media')

        try:
            proc = subprocess.run(cmd, cwd=str(repo_root), capture_output=True, text=True, timeout=300)
            if proc.returncode != 0:
                raise RuntimeError(f'incremental renderer failed ({proc.returncode}): {proc.stderr.strip()}')
            render_info = json.loads(proc.stdout.strip().splitlines()[-1])
            verify_staged_release(staging_dir, len(catalog), llms=llms)
            meta = {
                'releaseId': rev,
                'publishedAt': now_iso(),
                'catalogSha256': sha256_bytes(catalog_bytes),
                'catalogCount': len(catalog),
                'slugs': [e['pageId'] for e in catalog],
                'programDir': str(program_dir),
                'externalMediaCount': len(media_receipts),
                'render': render_info,
            }
            save_json_atomic(staging_dir / 'release-meta.json', meta)
            os.replace(staging_dir, final_dir)
        except BaseException:
            if staging_dir.exists():
                shutil.rmtree(staging_dir, ignore_errors=True)
            raise

        state = load_state(content_store)
        previous = state.get('current')
        atomic_switch_current(content_store, rev)
        state['previous'] = previous
        state['current'] = rev
        state.setdefault('history', []).append({
            'action': 'publish',
            'releaseId': rev,
            'previous': previous,
            'at': meta['publishedAt'],
            'catalogCount': len(catalog),
            'catalogSha256': meta['catalogSha256'],
        })
        save_json_atomic(content_store / 'state.json', state)
        pruned = prune_old_releases(
            content_store,
            keep_releases=keep_releases,
            protected_ids={x for x in (rev, previous) if x},
        )
        return {
            'releaseId': rev,
            'previous': previous,
            'catalogCount': len(catalog),
            'pruned': pruned,
            'externalMediaVerified': len(media_receipts),
        }


def rollback_release(content_store: Path, target_id: str | None = None) -> dict[str, Any]:
    """Atomically roll back `current` to the previous (or specified) retained release."""
    with store_lock(content_store):
        state = load_state(content_store)
        current = state.get('current')
        target = target_id or state.get('previous')
        require(target and target != current, f'no valid rollback target (current={current}, target={target})')
        atomic_switch_current(content_store, target)
        state['previous'] = current
        state['current'] = target
        state.setdefault('history', []).append({
            'action': 'rollback',
            'releaseId': target,
            'previous': current,
            'at': now_iso(),
        })
        save_json_atomic(content_store / 'state.json', state)
        return {'rolledBackFrom': current, 'current': target}


def rebuild_shell(
    *,
    repo_root: Path,
    program_dir: Path,
    content_store: Path,
    release_id: str | None = None,
    keep_releases: int = DEFAULT_KEEP_RELEASES,
    llms: bool = True,
    node_bin: str = 'node',
) -> dict[str, Any]:
    """Re-render the active published catalog against an upgraded website program shell."""
    state = load_state(content_store)
    current = state.get('current')
    require(current, 'no active content release to rebuild')
    active_dir = content_store / 'releases' / current
    catalog_path = active_dir / 'reading-data' / 'catalog.json'
    books_dir = active_dir / 'reading-data' / 'books'
    require(catalog_path.is_file() and books_dir.is_dir(), f'active release missing reading-data: {active_dir}')
    rev = release_id or f'shell-{datetime.now(BEIJING).strftime("%Y%m%dT%H%M%S")}'
    return publish_release(
        repo_root=repo_root,
        program_dir=program_dir,
        content_store=content_store,
        catalog_path=catalog_path,
        books_dir=books_dir,
        release_id=rev,
        keep_releases=keep_releases,
        llms=llms,
        node_bin=node_bin,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='cmd', required=True)

    pub = sub.add_parser('publish', help='Incrementally render and atomically publish a content release')
    pub.add_argument('--repo-root', type=Path, default=Path(__file__).resolve().parents[2])
    pub.add_argument('--program-dir', type=Path, required=True)
    pub.add_argument('--content-store', type=Path, required=True)
    pub.add_argument('--catalog', type=Path, required=True)
    pub.add_argument('--books-dir', type=Path, required=True)
    pub.add_argument('--release-id', default=None)
    pub.add_argument('--keep-releases', type=int, default=DEFAULT_KEEP_RELEASES)
    pub.add_argument('--require-external-media', action='store_true')
    pub.add_argument('--verify-remote-media', action='store_true')
    pub.add_argument('--fetch-cards', action='store_true')
    pub.add_argument('--no-llms', action='store_true')

    rb = sub.add_parser('rollback', help='Atomically switch current symlink back to previous release')
    rb.add_argument('--content-store', type=Path, required=True)
    rb.add_argument('--target', default=None)

    rs = sub.add_parser('rebuild-shell', help='Re-render active catalog for a new website program shell')
    rs.add_argument('--repo-root', type=Path, default=Path(__file__).resolve().parents[2])
    rs.add_argument('--program-dir', type=Path, required=True)
    rs.add_argument('--content-store', type=Path, required=True)
    rs.add_argument('--release-id', default=None)
    rs.add_argument('--keep-releases', type=int, default=DEFAULT_KEEP_RELEASES)
    rs.add_argument('--no-llms', action='store_true')

    st = sub.add_parser('status', help='Show current decoupled content store state')
    st.add_argument('--content-store', type=Path, required=True)

    args = parser.parse_args(argv)
    if args.cmd == 'publish':
        out = publish_release(
            repo_root=args.repo_root,
            program_dir=args.program_dir,
            content_store=args.content_store,
            catalog_path=args.catalog,
            books_dir=args.books_dir,
            release_id=args.release_id,
            keep_releases=args.keep_releases,
            require_external_media=args.require_external_media,
            verify_remote_media=args.verify_remote_media,
            fetch_cards=args.fetch_cards,
            llms=not args.no_llms,
        )
        print(json.dumps(out, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == 'rollback':
        print(json.dumps(rollback_release(args.content_store, target_id=args.target), indent=2, ensure_ascii=False))
        return 0
    if args.cmd == 'rebuild-shell':
        out = rebuild_shell(
            repo_root=args.repo_root,
            program_dir=args.program_dir,
            content_store=args.content_store,
            release_id=args.release_id,
            keep_releases=args.keep_releases,
            llms=not args.no_llms,
        )
        print(json.dumps(out, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == 'status':
        state = load_state(args.content_store)
        releases_dir = args.content_store / 'releases'
        retained = sorted(p.name for p in releases_dir.iterdir() if p.is_dir()) if releases_dir.is_dir() else []
        print(json.dumps({'state': state, 'retainedReleases': retained}, indent=2, ensure_ascii=False))
        return 0
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
