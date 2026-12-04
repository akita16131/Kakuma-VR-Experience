#!/usr/bin/env bash
# Tests supabase/schema.sql (tables, trigger, functions, row-level security) on a throw-away local
# PostgreSQL with a stand-in for Supabase's auth schema. Needs PostgreSQL 15+ binaries.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
TMP="$(mktemp -d)"
trap 'su postgres -c "$PGBIN/pg_ctl -D $TMP/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
chown postgres "$TMP" 2>/dev/null || true
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
run "$PGBIN/initdb -D $TMP/data -A trust -U postgres" >/dev/null
run "$PGBIN/pg_ctl -D $TMP/data -o '-k $TMP -p 55432 -c listen_addresses=' -l $TMP/log start -w" >/dev/null
PSQL="$PGBIN/psql -h $TMP -p 55432 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
run "$PSQL -f $ROOT/supabase/test/auth-stub.sql"
run "$PSQL -f $ROOT/supabase/schema.sql"
run "$PSQL -f $ROOT/supabase/schema.sql"   # must be safe to run twice
run "$PSQL -f $ROOT/supabase/test/rls-test.sql"
