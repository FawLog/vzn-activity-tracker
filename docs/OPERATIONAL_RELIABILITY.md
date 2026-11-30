# Operational reliability and disaster-recovery checks

## Scope and status

Application backup and audit utilities, test retry isolation, synthetic analytics
scale regression. No new schema, security controls, deployment workflow, timers,
retention policy, external storage service or production host changes in this PR.
Existing deployment backups and rollback contract remain in DEPLOYMENT.md.

## Backup and verification

Run only within the authorized VZN environment using the existing Compose
project and operator access. The existing `python -m app.backup create` command
takes a read-only-source online SQLite snapshot, verifies it, and publishes
the final timestamped file atomically without replacing an earlier backup.
A missing source, unrelated SQLite file, failed verification or name collision
fails closed. Incomplete files do not appear under the normal backup filename.
The verified file is private (0600 on POSIX). Do not copy a live SQLite/WAL pair.

Use a verified backup, not the live database, for a full read-only audit:
```sh
python -m app.backup verify /path/to/verified-backup.sqlite3
python -m app.data_audit /path/to/verified-backup.sqlite3
```
The second command reports aggregate counts, migration history/checksums,
SQLite integrity and foreign-key violations, overlapping/invalid membership
intervals, cross-group references, missing group profiles, review and calendar
link anomalies. A review-required status exits nonzero. Older schemas are
reported as needing review, not migrated. Historical unassigned events,
published records without sessions/completion reviews, and unconfirmed
profiles are informational, not presumed errors. Timestamp comparisons in the
audit are SQLite datetime comparisons; close boundary anomalies require human
review. No repair, migration, FIDs, names, credentials or private notes appear
in the report. An audit is not proof of completeness or correct game results.

## Recovery drill and off-host backup

A backup on the same host is not disaster recovery. Before enabling automatic
encrypted off-host transfer, the owner must select an approved separate
destination, retention/RPO/RTO, key custody and recovery access. This PR does
not assume a storage account or claim transfer/encryption already exists.
Recommended initial targets for owner review: daily verified off-host backup
(RPO up to 24h), retain 7 daily and 4 weekly copies subject to space/privacy,
and periodic recovery drills. Use a separate restricted destination and
client-side encryption with independently recoverable keys; never put the
key or database in GitHub or browser artifacts. Measure actual backup size,
transfer time and restore time before committing to a recovery-time target.

Drill on an isolated non-production host with an explicitly authorized copy:
verify the snapshot, restore into a NEW scratch database with
`python -m app.backup restore <snapshot> --database <scratch-path>`, audit the
scratch database, check expected counts and smoke-test the matching release.
Shared member credentials/sessions are revoked by existing restore semantics. Named personal accounts are disabled and their sessions revoked; the owner must review and reset credentials before re-enabling them.
Never restore over the running production database; follow DEPLOYMENT.md for
authorized maintenance. Record timestamp, release SHA, schema, integrity,
aggregate counts, duration and outcome privately. A successful CI test is not
proof that a real off-host backup exists or that a real recovery has been tested.

## Analytics and tests

The year-scale regression creates 100 synthetic members and 366 events over
365 days, 36,600 roster rows and 18,300 contribution results. It checks group
and player agreement, event coverage and same-day history projection reuse
(18,300 evaluations instead of 36,600). Records report duration as a pytest
property, not a fragile wall-clock pass threshold. Actual timings depend on
runner and data; measure real latency only through authorized, read-only
observations. No benchmark or browser execution on the production VPS.

Browser tests remain serial on the existing external runner. Before each
first attempt the test helper snapshots only the exact disposable CI database
using SQLite's backup API. If Playwright retries, restore that pre-test state
before the browser starts, so failed writes cannot collide with the next
attempt. A passing test keeps its state for subsequent fixtures. Checkpoints
are private temporary runner files and removed after success or final failure.
No external target, production path, workflow settings, assertions, retry
count or deployment gates are changed.
