#!/usr/bin/env bash
# Runs the migration and access tests in a throwaway local Postgres.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
dir=$(mktemp -d); work=$(mktemp -d)
cp "$here/stub.sql" "$here/access.sql" "$here/../migrations/0001_init.sql" "$work"
as() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown -R postgres "$dir" "$work"
cd "$work"
trap 'as "$bin/pg_ctl" -D "$dir/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir" "$work"' EXIT
as "$bin/initdb" -D "$dir/db" -U postgres -A trust >/dev/null
as "$bin/pg_ctl" -D "$dir/db" -o "-k $dir -c listen_addresses='' -c wal_level=logical" -l "$dir/log" -w start >/dev/null
for f in stub.sql 0001_init.sql access.sql; do as "$bin/psql" -h "$dir" -U postgres -qAt -v ON_ERROR_STOP=1 -f "$f" | sed '/^$/d' | tail -1; done
