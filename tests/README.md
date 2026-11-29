# Tests (v1.8.1)

| What | How | Needs |
|---|---|---|
| Database privacy (RLS, accounts/usernames, friend requests, revocation, impersonation, legacy-name mapping, upgrade-safe) | `tests/run_sql_tests.sh` | local Postgres 16 (`PGHOST`/`PGPORT`/`PGUSER` env vars; defaults assume a socket in `/tmp/pgsock`, port 54329) |
| Extension background logic (sign up/in/out, no anon fallback, NOT_SIGNED_IN / NO_HANDLE, friend functions) | `node tests/background.test.mjs` | Node 22+ |

The SQL tests run the real `supabase.sql` against a stand-in for Supabase's `auth` schema (`supabase_shim.sql`, test only) and
switch Postgres role + JWT claims exactly like PostgREST does, so "direct database request" cases are real role/RLS checks.
They do NOT cover: LeetCode itself, a real Supabase project, or a real browser. Use `MANUAL_CHECKLIST.md` for those.
