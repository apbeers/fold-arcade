#!/usr/bin/env bash
# Does a backup of the server's database really restore? Puts a dump into an EMPTY database on this machine, checks
# that every row arrived, runs the server's migrations on it and reads every save (server/saves/management/commands/
# check_saves.py). Used by .github/workflows/try-backup.yml, whose log is public: this prints only counts and what
# passed or failed; the output of the tools is kept back.
#
#   DATABASE_URL=postgres://fold:fold@localhost:5432/fold tools/try-backup.sh <dump file>
#
# It refuses any database that isn't on this machine or isn't empty: it can never write over the live one.
# PG_RESTORE, PSQL: other commands to use for these two (the workflow's run in the Postgres container).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
dump=${1:?a dump file} kept=$(mktemp -d)
trap 'rm -rf "$kept"' EXIT
PG_RESTORE=${PG_RESTORE:-pg_restore} PSQL=${PSQL:-psql}
fail() { echo "FAIL  $1"; [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error::$1"; exit 1; }
sql() { $PSQL "$DATABASE_URL" -qAtX -v ON_ERROR_STOP=1 -c "$1" 2>>"$kept/err"; }

[[ "${DATABASE_URL:-}" =~ ^postgres(ql)?://[^@/]*@(localhost|127\.0\.0\.1)(:[0-9]+)?/[A-Za-z0-9_]+$ ]] || fail "only a database on this machine"
tables="select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')"
[ "$(sql "$tables")" = 0 ] || fail "the database isn't empty (or can't be reached)"
[ -s "$dump" ] || fail "the backup is empty"

# (Heroku's extensions aren't on this Postgres, and nothing here uses them: only errors about anything else count)
$PG_RESTORE --no-owner --no-acl --dbname "$DATABASE_URL" < "$dump" > /dev/null 2> "$kept/restore"
bad=$(grep 'error:' "$kept/restore" | grep -vciE 'extension|heroku_ext')
[ "$bad" = 0 ] || fail "restoring it: $bad errors"
in_dump=$($PG_RESTORE --data-only --file - < "$dump" 2>/dev/null | awk '/^COPY .* FROM stdin;$/ && !on { on = 1; next } on && $0 == "\\." { on = 0; next } on { n++ } END { print n + 0 }')
rows=$(sql "select coalesce(sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint), 0)
  from pg_tables where schemaname not in ('pg_catalog', 'information_schema')")
[ "$in_dump" -gt 0 ] && [ "$in_dump" = "$rows" ] || fail "rows in the backup: $in_dump, restored: ${rows:-none}"
echo "PASS  restored: $(sql "$tables") tables, all $rows rows"

export DJANGO_SECRET_KEY=${DJANGO_SECRET_KEY:-only-for-this-check-only-for-this-check-only-for-this} DB_CONN_MAX_AGE=0
cd server || exit 1
uv run --quiet --locked python manage.py migrate -v0 > "$kept/migrate" 2>&1 || fail "the server's migrations don't run on it"
echo "PASS  the server's migrations run on it"
uv run --quiet --locked python manage.py check_saves 2> "$kept/check" || fail "its saves aren't whole"
echo "PASS  the backup restores"
