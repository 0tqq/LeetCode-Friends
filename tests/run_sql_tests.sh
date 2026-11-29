#!/usr/bin/env bash
# Rebuilds a scratch database, applies a "legacy" (pre-1.8.1) schema with seeded rows, then the REAL supabase.sql, then the tests.
# Usage: tests/run_sql_tests.sh   (needs a local Postgres 16; see README in this folder)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/.."
PGHOST="${PGHOST:-/tmp/pgsock}"; PGPORT="${PGPORT:-54329}"; PGUSER="${PGUSER:-postgres}"
export PGHOST PGPORT PGUSER
DB=lcf_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
P="psql -q -d $DB -v ON_ERROR_STOP=1"
$P -f "$HERE/supabase_shim.sql"
# legacy schema = everything in supabase.sql before the V1.8.1 section
awk '/V1.8.1 migration/ {exit} {print}' "$ROOT/supabase.sql" | head -n -1 > /tmp/legacy_part.sql
$P -f /tmp/legacy_part.sql 2>&1 | grep -v NOTICE || true
$P -c "insert into public.solutions(slug,username,language,code) values ('two-sum','oldalice','py','legacy-alice'),('two-sum','oldbob','py','legacy-bob'),('two-sum','Legacy_Name','py','legacy-nobody'),('two-sum','olddave','py','legacy-dave');
       insert into public.presence(username) values ('oldalice'); insert into public.contest_stats(username,rating) values ('oldalice',1700);"
$P -f "$ROOT/supabase.sql" 2>&1 | grep -v NOTICE || true
# PART 2 of the shipped legacy-mapping script is what the tests exercise
awk '/PART 2: apply/ {on=1; next} /PART 3:/ {on=0} on' "$ROOT/migrate_legacy_names.sql" > /tmp/lcf_map_part2.sql
$P -f "$HERE/rls_tests.sql" 2>&1 | grep -E "^(PASS|FAIL|==|ALL TESTS|psql|ERROR)" | sed -e 's/^psql:[^ ]* //'
