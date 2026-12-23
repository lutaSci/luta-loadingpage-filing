# Scheduled reading releases

The public repo contains the runner, UI and tests. Never commit the private queue snapshot, candidates, receipts or host settings. The initial seven new books and existing Heart Sutra stay on the public base. The remaining approved pages are compiled on the company host one slot at a time. No credentials for GitHub are needed there.

Run `node ops/reading/pack.mjs PREVIEW OPERATIONS TASKS OUTPUT` with the trusted approved preview checkout, current private Workspace reading operations directory and local SpecDev task directory. This verifies both script versions against the personal approvals and the Workspace approvals before writing a new private batch. Verify all prefixes in disposable copies with `python3 ops/reading/materialize.py SITE OUTPUT MANIFEST_SHA256 COUNT` and the normal website build. Never run the materializer inside a live checkout.

The host uses root-only private storage and a clean, pinned merged checkout. The operator installs only the tested runner and timer, pins the manifest SHA, main SHA and configuration hashes, and records the initial image and empty receipts. Before arming, test on loopback, verify the current catalogue and image, rule out other writers and pause the old publisher. Never arm both. Each run takes an exclusive lock. The preparation window opens 75 minutes before the Beijing slot. Only the matching 30-minute window can start a switch. No automatic backfill, parallel release or change of approved content. A persistent hold stops promotion. At the end of the queue the timer disables itself.

For maintenance, stop the timer, take the release lock and inspect the active image, public sitemap, health and receipts. Preserve the hold until a failed or interrupted deployment is reconciled. Never clear pending intent blindly. The previous image is retained for rollback. Three failed postflight checks trigger rollback and hold. Monitor the systemd journal, failure record and receipts. Copy verified receipts to the original private Workspace queue on reconnection. Never record a build or a started switch as a release.

The public checkout alone is incomplete after the first private release. Plain deploy.sh refuses deployment while the installation record exists. Before a website update, preserve and rebuild the already released prefix from the same verified manifest on the reviewed new base. Test locally and on loopback, confirm the public catalogue cannot shrink, then reconcile pins and image under lock. After the last release, reconcile all published sources through normal review before retiring this guard. Keep the approved archive private throughout.

## Decoupled content & OSS/CDN incremental publishing (Round 2+ target architecture)

To avoid O(N^2) Docker image duplication and narrow ECS egress bottlenecks when scaling to 60+ sutras:

1. **Externalize reading media to shared OSS + CDN (`ops/reading/media_oss.py`)**: upload immutable MP3 audio, covers and CBETA XML snapshots under content-addressed keys `website-reading/{media|sources}/{sha256}.{ext}` in `luta-public` OSS, served exclusively through `https://static.lutaai.co/...` (Cloudflare CDN, `Accept-Ranges: bytes`, immutable cache, no forced-download header). Never point browser media directly at `*.aliyuncs.com` default endpoints.
2. **Decouple website program from sutra content (`src/site/edition.js`, `nginx.conf`)**: the `applanding` container carries only the website program shell (~55–60 MB) and mounts the host content store read-only at `/usr/share/nginx/content-store:ro`. Nginx reads `/usr/share/nginx/content-store/current` (falling back cleanly to bundled `/usr/share/nginx/html` in standalone/CI containers).
3. **Incremental atomic release (`ops/reading/incremental_publish.py` + `scripts/incremental-reading.mjs`)**: publishing a new sutra stores its `book.json` once under `editions/<slug>/<sha256>/`, hard-links all published books into `releases/<rev>/reading-data/books/`, renders HTML/sitemap/ARD/`llms.txt` using the pinned SSR bundle (no `vite build`, no `docker build`), atomically swaps the relative symlink `current -> releases/<rev>`, and retains only the newest `keep_releases` snapshots (default `5`). Program upgrades re-render the live catalog with `rebuild-shell`; rollbacks swap `current` back atomically via `rollback`.

### Scheduled content handover

Keep the original queue and service installed until the final old receipt and its
notice have been reconciled. The scheduled path uses the same timer, release
lock, state, notification service and approved manifest chain. Never invoke a
second publisher. Keep standalone stores separate from scheduled stores.

1. Use `content_inputs.prepare` off-host with the verified original batch,
   the reviewed corrections and the actual public base. Keep its inventory
   private. Compare both scripts with the reviewed pages after normalizing only
   the media addresses. Include the Heart Sutra audio, cover and source. Build
   one reviewed shell without local reading media. Bind its actual Docker
   configuration ID independently of its website file digests.
2. Render each due prefix with `incremental_publish.publish_release` in an
   isolated builder store using external media and the pinned shell. Include
   approved card snapshots in the per-edition cache. Reject unapproved rows,
   incorrect alternates, changed passage data and early links. Only transport
   the verified output for each prefix, excluding private `release-meta.json`.
   Keep staged trees outside all HTTP roots. Check each first-use media object
   at its authorized time. A local map or successful upload alone is insufficient.
3. The private `content-inputs/<plan digest>` JSON binds `scope`
   (`scheduled-content-v1`), `commit`, `shell`, `manifest`, `parent` and ordered
   `prefixes`. Each entry binds the exact plan and slot, `tree_hash` digest and
   `newMedia` URL-to-SHA256 map. Start with the maintained last prefix, then
   append one entry per approved slot. Store the immutable trees alongside the
   plan under their separate digests. The independently authorized review must
   include the plan digest as `content`, the program hashes, shell ID,
   maintenance targets, expiry and new queue. A rehearsal is never a permit.
4. After approval, verify the exact host, storage, old jobs, media, rehearsal
   and rollback evidence. Only the designated operator can provision a fresh
   store with a readable `scheduled` marker containing the plan digest. The
   web server must be able to traverse the parent. Keep credentials, approval
   records, unpublished inputs and the original ledger outside the mount.
   The original OCI-only activation script is incompatible with this handover.
   Use the content adapter `ShellUpgrade` under `conditional.transition` after
   the separately reviewed installation checks. No production installer,
   scheduled job, credential or approval is supplied by merging this code.
5. The generated Compose override mounts the parent read-only for the shell
   and preserves the independent observation bind. The original image is kept
   for maintenance rollback. Each scheduled receipt identifies the composite
   version in the historical `image` field, and records `shell`, `content` and
   `contentPlan` independently. Never use a composite version as a Docker ID.
   The release ledger and relative pointer are authoritative in this mode.
   Confirm both origins, the exact prefix and notification acceptance after
   every slot. Reconcile an interrupted handover or uncertain notification
   before resuming. Never replace a missing live catalogue with the base seven.

### Slot-bound media supply (explicit opt-in)

By default the content adapter only checks existing CDN objects. Enabling
uploads requires a separately reviewed plan with `mediaMode` set to
`oss-versioned-v1` and the same `mediaPermit` SHA-256 in the installation pin
and the handover review. Keep the previous prefix's complete, verified media
inventory in the first entry. Later entries must contain exactly the first-use
objects derived from the approved bilingual rows. Verify the maintained
prefix's OSS and CDN inventory before the handover.

* Keep the private, owner-only `media-permits/<mediaPermit>` file outside
  the served store. It binds `scope` (the mode above), `status` (approved),
  `content` (plan digest), `bucket` (luta-public), `prefix` (website-reading/),
  `role`, timezone-aware `issued` and `expires`, and `exclusiveWriterEvidence`
  (digest of the operator's policy verification in the same directory).
* An independent cloud administrator must check exclusive write access to
  those keys. A local lock and the forbid-overwrite header cannot enforce this
  on a versioned bucket. Require enabled versioning, bucket versioning read,
  scoped version enumeration and read/write on the approved keys only. Do
  not grant delete, bucket modification or broader write access. Keep uploads
  off if the policy or effective permissions have not been confirmed.
* The release service uses the ECS instance role via IMDSv2. Verify its
  Python environment offline before enabling the runner. Tested with
  `oss2==2.19.1` and `alibabacloud-credentials==1.0.13`. No account key,
  dependency install, grant or job is provisioned by this change.

The existing tick holds the release lock. Preparation is private. Only in the
approved slot may a new object become public, before its page. The runner
records intent before each PUT, reuses byte-identical single versions, checks
OSS and CDN bytes, metadata and a nonzero MP3 seek, and binds the journal
digest into the page receipt. Keep these journals with the ledger. Transient
errors allow at most five media checks inside the slot, separate from page
switch attempts. Stop for conflicting history, unresolved writes or missing
evidence. Reconcile against the object versions and the previous live page
before resuming. Never delete an object, clear intent, skip a slot or resend
a notice to resolve an uncertain outcome.

## Appending a private batch after the last verified slot

Keep the original P08–P30 snapshot and its timer unchanged through completion. The four-argument packer remains for reproducing that exact historical queue. Later batches use the same seven public books plus the Heart Sutra as their starting catalogue. The previous private prefixes are carried forward in full. A change to the public base catalogue requires a separately reviewed migration.

### Offline packaging and rehearsal

Use the approved private Workspace schedule, the corresponding Reader task directories, and a trusted, frozen preview including its built `dist`. A single preview root works for a group. For independently approved versions use one root per plan under `PREVIEW/P31/`, `PREVIEW/P32/`, etc., with no shared catalogue at the top level. Do not execute untrusted preview code. Use a fresh private output directory outside Git.

The private approval JSON has `schema: 2`, a unique lowercase `batch` identifier, `previous` equal to the approved predecessor manifest SHA-256, `status: "approved"`, and a nonempty ordered `pages` array. Record only explicit scheduling authorization. Each page supplies:

- `plan` (next consecutive P number), `slot` (Beijing ISO time with seconds 00 and +08:00), `slug`, `task`, `receipt` and `snapshot` (filenames within the task). Preserve the queue column order, full-width separator after the plan, scheduled task/receipt reference and empty actual-release marker. Use 08:00 and 22:00 by default. Approved custom times must leave the 30-minute promotion windows disjoint.
- `artifactSha256` from the original review snapshot, `editionHashes` keyed by zh-cn and zh-tw, `assetHashes` keyed by public asset path, and `exceptions` as a list of approved gaps (plain, audio, generated cover) or an empty list. Use the key `cover` for a generated cover. Obtain the actual review decision and store reasons privately.
- The corresponding user receipt must contain the same artifact and asset hashes, `exceptions`, `version`, `published: false`, `state: "user_approved_scheduled"`, `targetPublishAt` matching the slot, `checksPassed: true` after the required page checks, and two entries in `pages` with path, editionHash and htmlSha256. A flag or checksum alone cannot establish identity, content approval or deployment permission.

```sh
node ops/reading/pack.mjs PREVIEW OPERATIONS TASKS OUTPUT --extend PREVIOUS_BUNDLE APPROVAL_JSON
python3 ops/reading/materialize.py DISPOSABLE_SITE OUTPUT CANDIDATE_SHA TOTAL_PRIVATE_PREFIX_COUNT
```

The new manifest contains only the new rows and the preceding digest. The bundle also contains all prior manifests and blobs by digest. Pin the output digest independently. In fresh disposable copies of the exact approved website revision, rehearse every new prefix using cumulative counts (23 for P30, 24 for P31), run the normal build and compare the catalogue, browser results, rollback image, and notification preview. Do not upload previews to the public repo or test with live credentials.

### Separately authorized handover

1. Wait for the former timer to finish and reconcile all releases, late-recovery evidence, maintenance and notification records. Keep writers stopped in the approved window. Preserve the old install record, bundle, image, service files and ledger. Install matching program versions for both services, including all Python dependencies beside `handoff.py`. Stage the new private bundle read-only under `/var/lib/luta-reading/approved-CANDIDATE_SHA` (substitute the exact digest). Never repoint or edit the old folder.
2. On the authorized host run `python3 handoff.py PREVIOUS_SHA CANDIDATE_SHA`. This takes both locks and checks the real host, current site, receipts, notification sizes and handover conditions. It does not switch, arm timers or send. Resolve any failure before proceeding. Do not override a missing, unknown or rejected notice or infer delivery from group visibility.
3. Only with explicit switch approval repeat with `--activate` to atomically replace just the install record with the new manifest and parent. The website revision and settings remain pinned. Read back the new pin and unchanged ledger, verify the first due time, then enable the existing notice watcher and the single release timer in that order. Keep the Mac checks and Workspace reconciler aligned with the new authorized dates. Never run two publishers.
4. Verify the first real slot separately using the ledger, public pages and one accepted notification. The last verified slot disables the timer. Reconcile notices before retiring the watcher. Before any new preparation, an authorized cancellation can restore the saved install record under both locks if all other state is unchanged. Once a preparation, intent or receipt exists, hold and reconcile first. Never rewind the ledger, replay old notices or remove already published pages. A live verification failure uses the preceding verified image and the existing rollback workflow.

## One notice per verified reading

Install the reviewed Python modules in a separate directory with the matching release and materializer modules. The independent notice service runs at boot and on atomic changes to the release ledger. It cannot deploy. Set up only the approved group's dedicated signed Feishu webhook in a root-only file outside Git. Never use release credentials, app credentials or a personal login. Enable the path unit and service only after an offline drill and checking which receipts already exist.

Only verified receipts produce a card. A card shows the recorded switch and verification times, both public links and the remaining schedule. Browser refreshes, builds, holds and rollbacks do not generate notices. The separate notice directory holds one record per plan. Accepted means the webhook acknowledged the request, not that a person read it. Check for missing receipts and non-accepted records at reconciliation. A connection failure before POST or explicit throttling permits bounded retries. Never blindly retry an uncertain write or remove a record to replay a message. Pause notices independently using a hold file in the notice directory. Disable the watcher after reconciling the final release.

Wait until 150 seconds after verification before the first notice. Recheck the holds and ledger after waiting. Only a pre-request connection failure, HTTP 429, or explicit Feishu throttling (11232, 99991400, 99991401) permits retries after 30, 60 and 180 seconds. Keep the notice unit timeout at 660 seconds with this policy. Other rejections, uncertain results and exhausted attempts require reconciliation. Check the record before any separately authorized manual resend. Never replay an existing record on startup.

## Optional reading directory

`npm run build` runs the original checks first. Its postbuild uses only the expanded editions in this build, including the separate Heart Sutra. The release queue stays private. New editions inherit the approved title, scope, credit and CBETA identifier. The reviewed descriptions and shortcuts in `scripts/llms-copy.mjs` apply only to matching routes, edition versions and identifiers. Bump the edition version when revising content and recheck any editorial override.

The worker has 10 seconds to stage the file and discovery links beside `dist`. It creates separate HTML files and hard-links unchanged assets. A directory failure logs `[llms] skipped` or `[llms] optional step unavailable` and retains the current, validated reading build without the directory. A normal reading build failure still stops the build.

- Run `npm run check:llms` after a local build to check the delivered links and digest. Keep it outside the scheduled build, release and notification gates. A failed directory check needs a separate investigation. Never replay a reading or notification for it.
- For a local off rehearsal use `LUTA_LLMS_ENABLED=false npm run build` and `LUTA_LLMS_ENABLED=false npm run check:llms`. Expect HTTP 404 and no discovery links. On recovery check for HTTP 200, UTF-8 plain text, no-store and a matching digest.
- The scheduled container does not inherit this local shell variable. A persistent pause requires the approved same-catalogue maintenance process below, with the directory step disabled in the pinned revision for subsequent builds. Preserve all released readings and check the next prefix before resuming.

## Same-catalogue website maintenance

A maintenance image or same-catalogue rollback needs its own verified link between readings. Never replace a historical receipt or edit `live` by hand. The release and notice services must use matching versions of `release.py` and `materialize.py`. Update the notice copies of `delivery.py` and `announcement.py` together with them. Once maintenance records exist, older readers cannot safely resume the queue. Keep compatible runners even when reverting the website.

1. During an approved maintenance window, stop the timer and keep other writers out. Under the release lock verify the current image, pinned manifest, receipts, catalogue, notice results and absence of holds, failures, preparations and pending work. Record the previous immutable image ID and SHA-256 of the current uncompressed sitemap. A previously prepared image without a matching `prepared_for` digest must be reconciled separately. Do not reuse it or clear a pending switch.
2. Use the exact released prefix for the reviewed image and its rollback. Verify both on loopback, including the complete catalogue, content and website scripts. After the authorized switch, reconcile the pinned checkout and flags, compare the live scripts on the origin and public site with the reviewed build and verify that the catalogue is unchanged. Keep the timer stopped throughout.
3. Hand off the lock to `release.record_maintenance(root, host, previous, target, sitemap_digest)` with the pre-switch evidence and the reviewed target image ID. Construct `Host` with the current installation pin and verified queue as in `main`. The function takes the lock itself. It only verifies and records an already active image, never deploys it. Read back the new `maintenance` entry, unchanged receipts, the active image and notice state before resuming the timer. On any mismatch keep the timer stopped and reconcile. An interrupted write must be checked before retry.
4. For a verified same-prefix rollback append another maintenance record. After a later reading is verified, rebuild the rollback for that longer prefix. An automatic rollback of an unverified reading instead retains the previous ledger, hold and pending intent for manual reconciliation. Never replay existing notices.

### Optional PostHog download path

Leave `.posthog-download-path.local` absent by default. The supported deployment script ignores inherited values for this flag. A separately approved change may set this regular file to `true` or `false` with an optional single LF. Both production builds use it. QA keeps PostHog disabled. No Google or Meta fields change.

Use a maintenance window with the same catalogue, compatible runners, a fresh settings pin and no pending or prepared image. Rebuild and verify both candidates and the next prefix. To revert, restore the prior setting and matching pin and use the verified same-catalogue rollback. A change to the file alone does not update a running image.

## Scoped gateway checks and manual recoveries

An operator can pin `gateway_scope` in the private install record after reviewing the exact file diff, matching the mounted and active configuration, and verifying the live catalogue. Without this pin the runner retains its full-file comparison. The scoped pin keeps the shared listener, protected hosts, route bodies and security policies. Only disjoint, terminal, single-host sibling routes and their membership in shared TLS/log lists are excluded. Ambiguous routing, runtime drift, a changed protected route or any other setting mismatch stops promotion. Do not re-pin an unreviewed change. Never reload the shared proxy from this runner.

The timer cannot skip a missed slot or automatically publish late. With separate operator authorization, hold both release and notice writers under their locks, verify the current prefix and previous image, stage and probe the approved next item, and preserve switch intent and actual verification times. Only after successful public verification, record the original slot and real times, retaining the release chain. To allow notification of an approved late receipt, store its exact `receipt_digest` keyed by plan in root-only `recovery-receipts.json` alongside the release ledger. Keep this evidence for later validation. Never authorize an entire time range, replay a notice, or change future slots. Verify the next preparation check before resuming normal monitoring.
