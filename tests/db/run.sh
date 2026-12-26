#!/usr/bin/env bash
# Runs the migrations + business-logic tests on an EMPTY Postgres database.
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres tests/db/run.sh
# Never point this at the real Supabase project: it truncates the tables.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to an empty test database}"
cd "$(dirname "$0")/../.."
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -c "drop schema if exists couples cascade; drop schema if exists public cascade; drop schema if exists storage cascade; drop schema if exists auth cascade; create schema public;" 2>/dev/null
"${PSQL[@]}" -f tests/db/00_supabase_mock.sql
for f in supabase/migrations/*.sql; do
  case "$f" in *_cron.sql) continue ;; esac   # pg_cron/vault aren't available locally
  "${PSQL[@]}" -f "$f"
done
"${PSQL[@]}" -f tests/db/scenarios.sql
"${PSQL[@]}" -f tests/db/couples.sql
