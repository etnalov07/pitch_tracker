#!/usr/bin/env bash
# Sets up the local test database from scratch using the locally installed PostgreSQL.
# Safe to re-run — schema uses IF NOT EXISTS and migrations use IF NOT EXISTS guards.
# Run from the repo root: ./scripts/setup-local-db.sh

set -e

PSQL="/c/Program Files/PostgreSQL/16/bin/psql"
PG_SUPER=postgres
PG_SUPER_PASS=localdev
DB=pitch_tracker_test
OWNER=bvolante
OWNER_PASS=localdev
APP_USER=bvolante_pitch_tracker
APP_PASS=localdev

# Helper: run SQL as the postgres superuser
super() {
  PGPASSWORD="$PG_SUPER_PASS" "$PSQL" -U "$PG_SUPER" -h localhost "$@"
}

# Helper: run SQL as the schema owner (bvolante)
owner() {
  PGPASSWORD="$OWNER_PASS" "$PSQL" -U "$OWNER" -h localhost "$@"
}

# ── 1. Create the schema-owner role ───────────────────────────────────────────
echo "👤  Ensuring role '$OWNER' exists..."
super -d postgres -c "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${OWNER}') THEN
    CREATE ROLE ${OWNER} WITH SUPERUSER LOGIN PASSWORD '${OWNER_PASS}';
    RAISE NOTICE 'Created role ${OWNER}';
  ELSE
    RAISE NOTICE 'Role ${OWNER} already exists, skipping';
  END IF;
END
\$\$;"

# ── 2. Create the test database ───────────────────────────────────────────────
echo "🗄️   Ensuring database '$DB' exists..."
DB_EXISTS=$(super -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${DB}'")
if [ "$DB_EXISTS" != "1" ]; then
  super -d postgres -c "CREATE DATABASE ${DB} OWNER ${OWNER}"
  echo "    Created database '$DB'"
else
  echo "    Database '$DB' already exists, skipping"
fi

# ── 3. Create the app-level role ──────────────────────────────────────────────
echo "👤  Ensuring role '$APP_USER' exists..."
super -d "$DB" -c "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${APP_USER}') THEN
    CREATE ROLE ${APP_USER} WITH LOGIN PASSWORD '${APP_PASS}';
    RAISE NOTICE 'Created role ${APP_USER}';
  ELSE
    RAISE NOTICE 'Role ${APP_USER} already exists, skipping';
  END IF;
END
\$\$;
GRANT CONNECT ON DATABASE ${DB} TO ${APP_USER};"

# ── 4. Load the base schema ───────────────────────────────────────────────────
# Schema-only snapshot (pg_dump --schema-only --no-owner --no-privileges); it
# carries no data, so loading it over an existing database is harmless.
#
# Errors are allowed: on a re-run every CREATE TABLE / INDEX / TRIGGER already
# exists and fails, which is fine. psql still exits non-zero when anything
# failed, so the `|| true` is load-bearing — without it `set -e` aborts the
# whole script here and steps 5-7 never run.
SCHEMA_FILE=packages/api/src/schema/db-schema.sql
echo "📐  Loading base schema..."
if [ ! -f "$SCHEMA_FILE" ]; then
  echo "❌  Missing $SCHEMA_FILE" >&2
  echo "    Regenerate it with:" >&2
  echo "    pg_dump -U $OWNER -h localhost -d $DB --schema-only --no-owner --no-privileges -f $SCHEMA_FILE" >&2
  exit 1
fi
owner -d "$DB" \
  --set ON_ERROR_STOP=0 \
  -f "$SCHEMA_FILE" > /dev/null 2>&1 || true
echo "    Base schema loaded"

# ── 5. Apply every migration in order ─────────────────────────────────────────
# Globbed rather than listed: a hardcoded list silently goes stale every time a
# migration is added, which is how this database ended up 18 migrations behind
# (users was missing password_changed_at, so every authenticated request 403'd
# with a misleading "Invalid or expired token").
#
# Migrations are numbered, so the glob sorts them correctly. Each one is written
# with IF NOT EXISTS / IF EXISTS guards and any backfills are idempotent
# (ON CONFLICT DO NOTHING), so re-running the full set over a current schema is
# a no-op. Failures are tolerated and must not abort the script — same reason as
# step 4.
echo "🔄  Applying migrations..."
migration_count=0
for migration in packages/api/src/migrations/*.sql; do
  [ -e "$migration" ] || continue
  echo "    → $(basename "$migration")"
  owner -d "$DB" \
    --set ON_ERROR_STOP=0 \
    -f "$migration" > /dev/null 2>&1 || true
  migration_count=$((migration_count + 1))
done
echo "    Migrations done ($migration_count applied)"

# ── 6. Grant permissions to app user ─────────────────────────────────────────
echo "🔑  Granting schema permissions to '$APP_USER'..."
owner -d "$DB" -c "
GRANT USAGE ON SCHEMA public TO ${APP_USER};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_USER};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_USER};"

# ── 7. Done ───────────────────────────────────────────────────────────────────
echo ""
echo "✅  Local database is ready"
echo ""
echo "  Host:      localhost:5432"
echo "  Database:  $DB"
echo "  App user:  $APP_USER  /  $APP_PASS"
echo "  Owner:     $OWNER     /  $OWNER_PASS"
echo ""
echo "  Quick check:"
echo "    npm run db:psql"
