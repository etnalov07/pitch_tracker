# Fix `setup-local-db.sh` — restore the missing schema snapshot, glob the migrations

| Field    | Value                                                |
| -------- | ---------------------------------------------------- |
| Date     | 2026-10-03                                           |
| Type     | `chore`                                              |
| Commit   | `ca5d07f`                                            |
| Versions | none — dev tooling only, no package runtime affected |

## Context

`scripts/setup-local-db.sh` claims to set the local database up "from scratch" and to be safe to
re-run. It had not been able to do either since **2026-05-13**.

Found the hard way twice in one session: first when the local database turned out to be 18 migrations
behind (`users` was missing `password_changed_at`, which
`middleware/auth.ts` queries on **every** authenticated request — the query threw, the catch returned
403, and the whole app failed with a misleading `"Invalid or expired token"`), and again when
migration `050` had to be applied by hand because the script would not pick it up.

Three separate faults, in the order they bite:

1. **The base schema file does not exist.** Step 4 loads
   `packages/api/src/schema/db-schema.sql`. Commit `9c040d9` ("Phase 1", 2026-05-13) deleted that
   file — along with `pt-schema.sql` and `updated-schema.sql` — and added `dump.sql` in their place.
   But `dump.sql` is a **data-only** dump: 0 `CREATE TABLE`, 0 `CREATE`/`ALTER` of any kind, just 40
   `COPY` blocks. No migration creates the core tables either (`pitches`, `games`, `users`… were all
   only in the deleted snapshot). So after that commit the repo contained no way to build the schema
   at all.
2. **`set -e` turned that into a silent early exit.** psql exits non-zero when the file is missing,
   so the script died at `📐 Loading base schema...` and steps 5–7 never ran. It printed no error —
   the psql output was redirected to `/dev/null 2>&1` — so it looked like it simply stopped.
3. **The migration list was hardcoded to `022`–`031`.** Even when it did run, everything from `032`
   onward was skipped. The repo is now at `050`.

## Plan (Decisions)

**D1 — Regenerate the schema snapshot rather than rebuild the schema from migrations.** The
migrations cannot produce a database on their own (nothing creates the core tables), so a snapshot is
load-bearing, not an optimisation. Regenerated from the fully-migrated local database with
`pg_dump --schema-only --no-owner --no-privileges`, restoring the exact path step 4 already expects.
`--no-owner --no-privileges` keeps it portable; step 6 grants to `bvolante_pitch_tracker` afterwards
as before.

**D2 — Glob the migrations instead of listing them.** A hardcoded list goes stale every time a
migration is added, which is precisely how the database drifted 18 behind. They are zero-padded and
numbered, so a plain glob sorts correctly and picks up everything added from now on with no
maintenance.

**D3 — Run _all_ migrations, not just those after the snapshot.** Checked first that this is safe:
every migration uses `IF NOT EXISTS` / `IF EXISTS` guards, and the only early data backfill
(`002_roles_orgs_invites.sql`) is `INSERT … ON CONFLICT (team_id, user_id) DO NOTHING`. Re-running
the full set over a current schema is a no-op, and it removes the need to track which migrations the
snapshot already contains — a number that would itself go stale.

**D4 — `|| true` on the psql calls that are allowed to fail.** Both step 4 and step 5 run with
`ON_ERROR_STOP=0` because re-runs legitimately fail on existing objects — but psql still exits
non-zero, which `set -e` treats as fatal. This is the one-character fault that hid the other two.

**D5 — Fail loudly when the snapshot is missing.** Rather than letting a missing file be swallowed
again, step 4 now checks for it and exits 1 with the exact `pg_dump` command to regenerate it. A
setup script that stops early should say so.

## What shipped

### scripts

- `setup-local-db.sh` step 4 — hoisted the path into `$SCHEMA_FILE`, added an existence check that
  exits 1 with regeneration instructions, added `|| true`, and rewrote the comment (the old one
  blamed harmless `gen_random_uuid()` errors, which was not what was failing).
- `setup-local-db.sh` step 5 — replaced the hardcoded `022`–`031` list with
  `for migration in packages/api/src/migrations/*.sql`, added `|| true`, and it now reports how many
  migrations it applied. Comment records why the list was removed.

### packages/api

- `src/schema/db-schema.sql` — restored (schema-only, 41 tables, 3 functions, ~95 KB). Not shipped in
  the api build; it is a dev-setup artifact, so no version bump.

## Verification

**From scratch** — dropped and recreated a throwaway `pitch_tracker_scratch` database and ran the
script against it (a copy with only the `DB=` line changed, so the real dev database was never at
risk):

- exits **0** and reaches step 7, where it previously died at step 4;
- **41 tables** created, matching the source database;
- spot-checked the columns that the drift had been hiding — `users.password_changed_at`,
  `users.registration_type`, `performance_summaries.window_key` (added in `045`),
  `pitches.prev_state`, `games.scouting_focus` — all present;
- **51 migrations applied**, against the 10 the old list named.

**Re-run safety** — ran it a second time against the same database: exit 0, still exactly 41 tables,
51 migrations, nothing duplicated.

**Non-destructive on an existing database** — ran the real script against the live dev database:
exit 0, `pitches` 380 before and 380 after, 11 users intact.

**Regression** — api suite 46 suites / 641 tests passing after the database work. The scratch
database was dropped and the temporary files removed.

## Out of scope (deferred)

- **A real migration runner.** There is still no applied-migrations ledger: the script re-applies all
  51 every time and relies on each being idempotent. That is fine at this size and genuinely
  self-healing, but a `schema_migrations` table would make ordering and partial failures explicit.
  `packages/api` has no `migrate` script, so production migrations are still applied by hand.
- **Regenerating the snapshot automatically.** It is a manual `pg_dump` when the schema changes; the
  script now tells you the exact command if it is missing, but nothing detects staleness.
- **`dump.sql`.** Left untouched — it is a 1.4 MB data-only dump containing real-looking emails and
  bcrypt password hashes, tracked in git. Whether it should still be in the repo at all is a separate
  call.
- **Duplicate migration number `024`** (`024_performance_summaries_per_pitcher.sql` and
  `024_scouting_focus.sql`). The glob orders them deterministically, so this is harmless today, but
  it is a trap worth renumbering.
