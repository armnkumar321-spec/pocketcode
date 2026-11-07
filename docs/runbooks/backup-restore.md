# Runbook: backups and restore

Blueprint §15 (data loss): managed Postgres with daily backups and 7-day PITR, a tested restore
every month, and local-first copies on devices. §16 launch gate: one restore drill before launch.

## What is backed up

| Data                                   | Where it lives             | Backup                                                                     |
| -------------------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| Accounts, projects, files, submissions | Managed Postgres (Mumbai)  | Provider daily snapshots + PITR, 7 days, encrypted at rest by the provider |
| Problems and test cases                | Postgres, rebuilt from git | `content/problems` + `build.py` + `problems:import` recreate them          |
| Sessions, rate limits, queues          | Redis                      | None needed: losing it signs people out and drops in-flight runs           |
| Unsynced edits                         | Each device's IndexedDB    | Local-first: they sync again once the server is back                       |

Redis is not backed up on purpose. Nothing in it is the only copy of user data.

## Monthly drill (and the launch-gate drill)

Run from any machine with Docker and the repo. It needs read access to the database and nothing else.

```bash
DRILL_SOURCE_URL='postgres://readonly_user:…@host:5432/pocketcode?sslmode=require' \
  pnpm --filter @pocketcode/api backup:drill
```

Without `DRILL_SOURCE_URL` it uses `DATABASE_URL` (the dev compose database by default).
`--keep <file.dump>` keeps the dump (custom format) instead of deleting it.

What it does:

1. Opens a `REPEATABLE READ` transaction on the source and exports its snapshot.
2. In that snapshot: row count and an order-independent content hash of every table in `public` and
   `drizzle`, plus sequence values.
3. `pg_dump --snapshot` from the same snapshot, so the dump matches the numbers even while users are
   writing.
4. Restores into a fresh database in a throwaway `postgres:16-alpine` container.
5. Recomputes the numbers on the restored copy, checks migrations are at head (`migrate` applies
   nothing), and compares. Exit 0 = pass. The container is always removed.

Sequences are read outside the snapshot (Postgres sequences are not transactional), so under load a
restored sequence can be **ahead** of the snapshot. That is safe and reported as "ahead". Behind
fails the drill.

If the source host is `localhost`/`127.0.0.1` the script reaches it from the container as
`host.docker.internal`. Override with `DRILL_SOURCE_URL_DOCKER` if your network differs.

Record each drill in the log at the bottom.

## Real restore (production incident)

1. **Stop writes.** Scale the API to zero (or put it in maintenance), so nothing writes to the
   damaged database while you decide on a restore point. Devices keep working offline.
2. **Pick the restore point.** From the incident timeline: the last moment before the bad migration
   or deletion. PITR gives any second in the last 7 days.
3. **Restore to a new instance/branch** with the provider's PITR (never in place). Keep the damaged
   database untouched until the incident is closed.
4. **Check the restored copy:** run the drill script with `DRILL_SOURCE_URL` pointing at the restored
   instance. It proves the copy is readable, complete and at the expected migration.
5. **Point the API at it:** update `DATABASE_URL` in the secret store, run
   `pnpm --filter @pocketcode/api db:migrate` (the deploy step that runs before the API starts), then
   start the API and check `/ready` returns `{"db":true,"redis":true}`.
6. **Problems:** if test cases are missing, run `problems:import` (idempotent).
7. **Tell users** if data between the restore point and the incident is lost. Edits made on devices
   after the restore point are still on those devices: sync pushes them again, and a conflict shows
   the conflict sheet instead of overwriting.
8. Write the incident note: cause, restore point, time to restore, data lost.

## Drill log

| Date       | Source                     | Tables / rows | Dump    | Dump + restore + compare | Result                                          | By     |
| ---------- | -------------------------- | ------------- | ------- | ------------------------ | ----------------------------------------------- | ------ |
| 2026-11-07 | dev compose (local)        | 17 / 1,275    | 27.5 MB | 8.6–10.1 s               | Pass                                            | Claude |
| 2026-11-07 | dev, 400 inserts during it | 18 / 1,373    | 27.5 MB | 9.7 s                    | Pass (table data identical, one sequence ahead) | Claude |

The launch-gate drill must also be run once against the real managed database (staging or
production) after deployment. That row is still missing.
