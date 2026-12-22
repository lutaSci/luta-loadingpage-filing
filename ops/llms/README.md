# Temporary production llms.txt observation

This is an opt-in, single 28-day experiment. The base Compose service has
no observation mount. Only the pinned reading runner can add it during an
authorized promotion or rollback. The observer, its timer, cleanup and report
remain separate from publishing, notices and analytics. The existing Docker
access log policy is unchanged. Retention here covers only the extra records.

## Local verification

From the website root, run `python3 -B -m unittest discover -s ops/llms` and
`python3 -B -m unittest discover -s ops/reading`. For the isolated Nginx test,
run `python3 -B ops/llms/smoke.py` with Docker and a cached nginx:1.27-alpine
image. It creates only local fixtures and disposable containers without external
network access. The Python clock fixtures cover 672 hours, expiry and failures.
The smoke test also fills a 1 MiB disposable tmpfs and checks the directory,
sutra route and health endpoint independently of capture.

## Operating contract

* Follow [same-catalogue maintenance](../reading/README.md). A new checkout
  alone cannot update the installed host runner. Verify its exact version,
  the maintenance and rollback candidates, the next approved prefix and the
  local Docker/Compose bind error messages before a separately approved
  cutover. Do not run a plain public deploy. QA has no observation mount.
* Use a local, persistent, root-controlled directory outside all Git trees and
  web roots. No symlinks, untrusted writers, network mounts or shared QA data.
  Before the first container bind, provision a persistent, bounded filesystem
  for /var/lib/luta-llms including its inbox. Verify ownership, mount persistence
  across reboot, available inodes and the actual backing space. Do not use a
  volatile test volume for real data. The arm command requires at most 64 MiB
  total and at least 32 MiB free on that volume. This bounds bursts even if
  the timer stops. The host root and /var/lib/luta-reading each need 3.5 GiB
  free. Verify service clock and UTC container time.
  Verify the effective Nginx worker group on the real mount, including UID/GID
  remapping. Only the worker group can append to pre-created hourly files.
* Only after separate operational approval, install the reviewed program under
  /opt/luta-llms and the two units in the system service directory. Verify the
  units, check the timer schedule and connect failed units and gap warnings to
  existing operator monitoring. No outgoing alert channel is configured here.
  Run the following as the authorized operator with a future UTC hour and the
  numeric worker group. Arm before the approved same-catalogue switch, leaving
  time to check the running container's mount before the start hour. Enabling
  the timer does not attach a volume to an existing container. Verify the first
  check and the next container change.

      python3 -I -B /opt/luta-llms/observe.py arm --start-utc YYYY-MM-DDTHH --nginx-gid GID
      systemctl daemon-reload
      systemctl enable --now luta-llms.timer
      systemctl status luta-llms.timer luta-llms.service
      journalctl -u luta-llms.service
      python3 -I -B /opt/luta-llms/observe.py report

  The arm action prepares exactly 672 hourly files in /var/lib/luta-llms/inbox/open.
  Only a matching UTC filename enables logging. The end is exclusive even if
  systemd is down. A repeated arm cannot extend the window. Do not backdate it
  to the original website deployment. UTC offsets for Beijing are +8 hours.
* Every five minutes, from minute 02, a loopback GET checks the production Host,
  text type, cache policy, body and a newly appended probe record. It records the
  digest of the received directory. Check it against the approved artifact at
  release. Each closed hour shows coverage only when all twelve checks and the
  corresponding instance records exist. Check both sides of a switch. A change
  within an hour without a matching probe is a gap. Even full sampling cannot
  rule out brief outages. Never interpret missing hours as zero traffic.
* Hourly records include only a method class, status, presence of a body,
  text type, finite source label and Docker instance prefix. No raw headers,
  IPs, query strings, paths, request IDs or bodies are copied. Requests with
  protected parameters follow the existing exclusion rules. Source labels
  are unverified. A Googlebot label does not identify AI search. Exclude probes,
  release tests and Lighthouse. Keep scripts and unknown callers separate.
  A candidate is a non-empty GET 200 text response on a sampled instance.
  It proves neither model use nor citation. Check the Markdown results alongside
  the separate platform tests. GA4 measures downstream visits.
* Each closed hour has a separate checksum covering its hour, counts, version,
  detail digest and probe receipt digest. Detail and probe markers expire seven
  days after the hour closes, following a fresh comparison. The final report
  requires all hourly summaries and checksums, with a fresh comparison for
  remaining detail. These checks detect accidental changes in a trusted local
  directory. Anyone with root access could replace both a file and its checksum.
  Hourly summaries and their checksums expire after 35 days, once the final
  Markdown report has been saved and verified. The first
  summary therefore survives the entire observation plus at least seven days.
  After the last expiry (day 63), the start marker becomes finished and systemd
  skips subsequent runs. Preserve report.md, report.sha256 and the completion
  marker. Retire the inactive timer and mount at authorized maintenance.

## Switching and recovery

With a valid start marker, the runner tries the immutable target image as the
Nginx worker without network access. It checks the first or current UTC file
without appending. The probe is limited to eight seconds. An absent, expired,
paused or unsafe directory or failed probe leaves the mount out. A new queue
hold during the check stops promotion. Docker must not create a missing bind
source. On a recognized failure of this specific bind during replacement,
Compose gets one retry with the same image and no capture. Check the actual
image, health and catalogue after switching. Unrelated errors, timeouts and a
failed retry follow normal release error handling.

Check the release journal for llms warnings and the observer for missing
receipts. Treat uncovered intervals as unknown, including gaps between probes.
If a switch omitted the volume, repairing the directory alone will not attach
it. Resume at the next verified replacement or a separately approved
same-catalogue switch under the release lock. Confirm an actual new probe
receipt and version. Never replay a release or notice, clear a hold, backfill
checks or restart the 28-day clock to recover logging.

Failures exit nonzero in the separate service journal. Investigate promptly.
Keep affected evidence and report partial coverage for missed checks. Fix
permissions, clock or storage independently, verify the files against their
summaries and repeat the tick. Never discard a bad hour to create a passing
report. No probe or cleanup failure should trigger a reading retry.

A failed probe or malformed record still allows other healthy hours to be
summarized. Any failed verification blocks expiry. If a purge is interrupted,
recheck remaining evidence. An orphan checksum, changed file or lost final
report after partial expiry requires operator reconciliation. Never re-create
a full report from surviving hours alone.

At 16 MiB of inbox detail, below 8 MiB free on the observer volume, or below
3.5 GiB free on either the host root or release filesystem during observation,
the check renames open to paused. This stops further
recording and automatic deletion. For an emergency pause, stop this timer only,
wait for any running check and rename the dedicated open directory to paused
inside the inbox. Preserve all evidence. Stopping only the timer leaves the
hourly files active. After authorized reconciliation and relief of pressure,
restore the original open directory and timer without shifting the window.
A gap remains a gap. Roll back the website only under the same-catalogue
maintenance procedure if the website itself is affected.
