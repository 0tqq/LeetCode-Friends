-- V1.8.1 RLS / privacy tests. Four accounts: alice (A), bob (B), carol (C), dave (D) + eve (never verifies).
-- Everything below runs against the REAL supabase.sql, as the real Postgres roles (anon / authenticated / service_role).
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

create schema if not exists t;
grant usage on schema t to anon, authenticated, service_role;

create or replace function t.uid(n text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || case n when 'alice' then '1' when 'bob' then '2' when 'carol' then '3'
          when 'dave' then '4' when 'eve' then '5' when 'alice2' then '6' else '9' end)::uuid $$;
create or replace function t.login(n text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', false);               -- come back to superuser first (setup / chaining)
  perform set_config('request.jwt.claims', json_build_object('sub', t.uid(n), 'role', 'authenticated')::text, false);
  perform set_config('role', 'authenticated', false);
end $$;
create or replace function t.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', false);
  perform set_config('request.jwt.claims', '', false);
  perform set_config('role', 'anon', false);
end $$;
create or replace function t.root() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', false);
  perform set_config('request.jwt.claims', '', false);
end $$;
create or replace function t.service() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', false);
  perform set_config('request.jwt.claims', '', false);
  perform set_config('role', 'service_role', false);
end $$;
create or replace function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'PASS: %', msg;
end $$;
-- run a query, return its row count (as whoever is currently logged in)
create or replace function t.n(q text) returns bigint language plpgsql as $$
declare r bigint; begin execute 'select count(*) from (' || q || ') s' into r; return r; end $$;
-- run an UPDATE/DELETE, return how many rows it touched (as whoever is currently logged in)
create or replace function t.rows(q text) returns bigint language plpgsql as $$
declare r bigint; begin execute q; get diagnostics r = row_count; return r; end $$;
-- the statement MUST fail with a message matching pat
create or replace function t.denied(q text, pat text, msg text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlerrm ~* pat then raise notice 'PASS: %  [%]', msg, sqlerrm; return; end if;
    raise exception 'FAIL: % -- failed with the WRONG error: %', msg, sqlerrm;
  end;
  raise exception 'FAIL: % -- statement unexpectedly succeeded', msg;
end $$;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ---------- setup ----------
select t.root();
insert into auth.users(id) select t.uid(x) from unnest(array['alice','bob','carol','dave','eve','alice2']) x;
-- legacy (pre-1.8.1) rows already in the table: alice, bob, and a name that nobody will ever verify
-- (seeded by the driver before migration)

-- sign-in helpers: a "real account" claims a handle; an anonymous session cannot
create or replace function t.login_anon(n text) returns void language plpgsql as $$
begin
  perform t.root();
  perform set_config('request.jwt.claims', json_build_object('sub', t.uid(n), 'role', 'authenticated', 'is_anonymous', true)::text, false);
  perform set_config('role', 'authenticated', false);
end $$;
grant execute on function t.login_anon(text) to authenticated;
-- =====================================================================================================
\echo '== 1. Anonymous (anon key only) is locked out of everything =='
select t.anon();
select t.denied('select * from public.solutions',        'permission denied', 'anon cannot read solutions');
select t.denied($$insert into public.solutions(slug,username,code) values ('x','alice','evil')$$, 'permission denied', 'anon cannot insert solutions');
select t.denied('update public.solutions set code = ''x''', 'permission denied', 'anon cannot update solutions');
select t.denied('select * from public.presence',         'permission denied', 'anon cannot read presence');
select t.denied('select * from public.contest_stats',    'permission denied', 'anon cannot read contest_stats');
select t.denied('select * from public.friend_links', 'permission denied', 'anon cannot read friendships');
select t.denied('select * from public.profiles',         'permission denied', 'anon cannot read profiles');
select t.denied('select public.lcf_whoami()',            'permission denied', 'anon cannot call whoami');
select t.denied($$select public.friend_request('alice')$$, 'permission denied', 'anon cannot send friend requests');
select t.denied('select public.friend_list()', 'permission denied', 'anon cannot list friends');

\echo '== 2. Signed in but with NO username yet (eve): no data, no writes =='
select t.login('eve');
select t.ok(t.n('select 1 from public.solutions') = 0, 'an account without a username sees zero solutions (old rows are unowned and hidden)');
select t.denied($$insert into public.solutions(slug,username,code) values ('x','alice','evil')$$, 'no_handle', 'cannot insert before choosing a username');
select t.denied($$select public.friend_request('alice')$$, 'no_handle', 'cannot send friend requests before choosing a username');
select t.denied('select public.friend_list()', 'no_handle', 'cannot list friends before choosing a username');
select t.denied('select * from public.profiles', 'permission denied', 'clients cannot read the profiles table');
select t.denied($$insert into public.profiles(user_id, handle) values ('00000000-0000-0000-0000-000000000005','alice')$$, 'permission denied', 'clients cannot write profiles directly');
select t.denied($$insert into public.friend_links(user_lo,user_hi,requested_by,status) values ('alice','eve','eve','accepted')$$, 'permission denied', 'client cannot write friendships directly');
select t.denied('select * from public.friend_links', 'permission denied', 'client cannot read the friendship table directly');
select t.denied($$update public.friend_links set status = 'accepted'$$, 'permission denied', 'client cannot update friendships directly');
select t.denied('delete from public.friend_links', 'permission denied', 'client cannot delete friendships directly');

\echo '== 3. Choosing a username, and attaching OLD rows with the admin script =='
select t.login_anon('eve');
select t.denied($$select public.lcf_claim_handle('eve_handle')$$, 'account_required', 'an anonymous session cannot claim a username');
select t.login('alice');
select t.denied($$select public.lcf_claim_handle('ab')$$, 'invalid_handle', 'too-short usernames rejected');
select t.denied($$select public.lcf_claim_handle('bad name!')$$, 'invalid_handle', 'invalid characters rejected');
select t.denied($$select public.lcf_claim_handle('oldalice')$$, 'name_reserved', 'a name that still has old unclaimed rows is reserved (nobody can grab it)');
select t.denied($$select public.lcf_claim_handle('LEGACY_name')$$, 'name_reserved', 'reservation is case-insensitive');
select t.ok((public.lcf_claim_handle('alice')->>'handle') = 'alice', 'alice picks a username');
select t.denied($$select public.lcf_claim_handle('alice_two')$$, 'already_has_handle', 'one username per account, no renaming');
select t.login('bob');   select public.lcf_claim_handle('bob');
select t.login('carol');
select t.denied($$select public.lcf_claim_handle('ALICE')$$, 'handle_taken', 'usernames are unique, case-insensitively');
select public.lcf_claim_handle('Carol');
select t.login('dave');  select public.lcf_claim_handle('dave');
select t.login('alice');
select t.ok((public.lcf_whoami()->>'handle') = 'alice', 'whoami returns the username');
select t.root();
select t.ok((select count(*) from public.solutions where owner_id is null) = 4, 'old rows are NOT claimed automatically by whoever registers the name');
select t.ok((select count(*) from public.solutions where owner_id = t.uid('alice')) = 0, '(alice has no rows yet)');
-- the admin script (migrate_legacy_names.sql): list of old name -> handle, only existing usernames are touched
create temp table name_map (old_name text, handle text);
insert into name_map values ('oldalice','alice'), ('oldbob','bob'), ('olddave','dave'), ('Legacy_Name','nobody_has_this_yet');
\i /tmp/lcf_map_part2.sql
select t.ok((select count(*) from public.solutions where owner_id = t.uid('alice') and username = 'alice') = 1, 'old solution row attached to alice (owner and name set)');
select t.ok((select count(*) from public.solutions where owner_id is null and username = 'Legacy_Name') = 1, 'a mapping to a username that does not exist yet leaves the row untouched');
select t.ok((select count(*) from public.solutions where owner_id is null) = 1, 'only that one row is still unclaimed');
select t.ok((select owner_id from public.presence where username='alice') = t.uid('alice'), 'old presence row attached');
select t.ok((select owner_id from public.contest_stats where username='alice') = t.uid('alice'), 'old contest row attached');
select t.ok((select count(*) from public.solutions where owner_id = t.uid('bob')) = 1 and (select count(*) from public.solutions where owner_id = t.uid('dave')) = 1, 'bob and dave got their rows too');
\i /tmp/lcf_map_part2.sql
select t.ok((select count(*) from public.solutions) = 4, 're-running the script changes nothing (idempotent)');

\echo '== 4. Impersonation: nobody can write as, or modify, someone else =='
select t.login('alice');
insert into public.solutions(slug, username, code, owner_id) values ('add-two', 'bob', 'alice-pretends-to-be-bob', t.uid('bob'));
select t.root();
select t.ok((select username || '/' || owner_id::text from public.solutions where slug='add-two') = 'alice/' || t.uid('alice')::text,
            'client-supplied username/owner_id are overwritten by the database (stamped as alice)');
select t.login('alice');
select t.ok(t.rows($$update public.solutions set code='hacked' where username='bob'$$) = 0,
            'alice cannot update bob''s rows');
-- the extension upserts presence with on_conflict=username; sending bob's name must not touch bob's row
select t.root(); insert into public.presence(username, owner_id) values ('bob', t.uid('bob'));
create temp table bob_before as select last_seen from public.presence where username='bob';
select pg_sleep(0.05);
select t.login('alice');
insert into public.presence(username, owner_id) values ('bob', t.uid('bob'))
  on conflict (username) do update set last_seen = now();
select t.root();
select t.ok((select last_seen from public.presence where username='bob') = (select last_seen from bob_before),
            'alice''s upsert of "bob" did not move bob''s presence (it was stamped as alice)');
select t.ok((select count(*) from public.presence where owner_id = t.uid('alice')) = 1, 'alice has exactly one presence row (hers)');
select t.login('alice');
select t.ok(t.rows($$delete from public.presence where username='bob'$$) = 0, 'alice cannot delete bob''s presence');
select t.ok(t.rows($$delete from public.contest_stats where username='alice'$$) = 1, 'alice can delete her own contest row (opt-out still works)');
select t.root();
insert into public.contest_stats(username, rating, owner_id) values ('alice', 1700, t.uid('alice'));

\echo '== 5. No relationships reported yet: everyone sees only their own data =='
select t.root();
-- give bob and carol some solutions of their own (as real clients)
select t.login('bob');   insert into public.solutions(slug, username, code, language) values ('two-sum','x','bob-two-sum','py') on conflict (slug, username) do update set code = excluded.code;
select t.login('carol'); insert into public.solutions(slug, username, code, language) values ('two-sum','x','carol-two-sum','py'), ('three-sum','x','carol-three-sum','py');
select t.login('dave');  insert into public.solutions(slug, username, code, language) values ('two-sum','x','dave-two-sum','py') on conflict (slug, username) do update set code = excluded.code;
select t.login('alice'); insert into public.solutions(slug, username, code, language) values ('two-sum','x','alice-two-sum','py') on conflict (slug, username) do update set code = excluded.code;
select t.ok(t.n($$select 1 from public.solutions where slug='two-sum'$$) = 1, 'alice (no relationships) sees only her own two-sum');
select t.login('carol'); select t.ok(t.n($$select 1 from public.solutions$$) = 2, 'carol sees only her own 2 rows');
select t.login('dave');  select t.ok(t.n($$select 1 from public.solutions where username <> 'dave'$$) = 0, 'dave sees no one else');

\echo '== 6. Requests alone grant nothing; nobody can accept for someone else =='
select t.login('alice'); select t.ok((public.friend_request('bob')->>'status') = 'requested', 'alice sends bob a request');
select t.ok(t.n($$select 1 from public.solutions where username = 'bob'$$) = 0, 'a pending request gives alice NO access to bob');
select t.ok((public.friend_request('bob')->>'status') = 'already_requested', 'asking twice is harmless');
select t.denied($$select public.friend_respond('bob', true)$$, 'no_such_request', 'alice cannot accept the request she sent herself');
select t.login('carol');
select t.denied($$select public.friend_respond('alice', true)$$, 'no_such_request', 'carol cannot accept a request that was never sent to her');
select t.denied($$select public.friend_respond('bob', true)$$, 'no_such_request', 'carol cannot accept alice''s request to bob');
select t.login('dave');
select public.friend_request('alice'); select public.friend_request('bob'); select public.friend_request('carol');
select t.ok(t.n($$select 1 from public.solutions where username <> 'dave'$$) = 0, 'dave asked everyone but sees nobody');
select t.login('alice'); select t.ok(t.n($$select 1 from public.solutions where username = 'dave'$$) = 0, 'and nobody sees dave');
select t.ok((public.lcf_whoami()->>'incoming')::int = 1, 'alice has 1 incoming request (dave)');
select t.login('bob');   select t.ok((public.lcf_whoami()->>'incoming')::int = 2, 'bob has 2 incoming requests (alice, dave)');
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 0, 'bob cannot see alice before accepting');

\echo '== 7. The addressed person accepts -> access in both directions =='
select t.login('bob'); select t.ok((public.friend_respond('alice', true)->>'status') = 'accepted', 'bob accepts alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 2, 'bob now sees alice''s 2 solutions');
select t.ok(t.n($$select 1 from public.solutions where username = 'Carol'$$) = 0, 'bob still cannot see carol');
select t.login('alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'bob'$$) = 1, 'alice now sees bob');
select t.ok((select code from public.solutions where username='bob' and slug='two-sum') = 'bob-two-sum', 'alice can read bob''s code (direct CODE request)');
select t.ok(t.n($$select slug,username,updated_at from public.solutions order by updated_at desc limit 1000$$) = 3, 'badges/leaderboard query for alice: her 2 rows + bob''s 1 (no carol, dave, or unowned rows)');
select t.ok(t.n($$select id,slug,username,language,avatar_url,updated_at from public.solutions order by updated_at desc limit 40$$) = 3, 'Recent feed for alice: same 3 rows');
select t.ok(t.n($$select 1 from public.presence$$) = 2, 'presence: alice sees herself + bob only');
select t.ok(t.n($$select 1 from public.contest_stats$$) = 1, 'contest: alice sees only her own row (bob has none)');
select t.ok((select count(*) from json_array_elements(public.friend_list()->'friends')) = 1, 'friend_list shows exactly 1 friend');
select t.ok((public.friend_list()->'friends'->0->>'username') = 'bob', 'and it is bob');

\echo '== 8. Asking back is a yes (mutual request) =='
select t.login('carol'); select t.ok((public.friend_request('alice')->>'status') = 'requested', 'carol asks alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 0, 'still nothing for carol');
select t.login('alice'); select t.ok((public.friend_request('carol')->>'status') = 'accepted', 'alice asks carol back: that accepts');
select t.ok(t.n($$select 1 from public.solutions where username = 'Carol'$$) = 2, 'alice sees carol''s 2 solutions');
select t.login('carol'); select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 2, 'carol sees alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'bob'$$) = 0, 'carol does NOT see bob: friendship is not transitive');
select t.login('bob');   select t.ok(t.n($$select 1 from public.solutions where username = 'Carol'$$) = 0, 'bob does NOT see carol');

\echo '== 9. Removal revokes immediately; cancelling; re-adding =='
select t.login('bob'); select t.ok((public.friend_remove('alice')->>'removed')::int = 1, 'bob unfriends alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 0, 'bob loses alice immediately');
select t.ok(t.n($$select 1 from public.presence where username = 'alice'$$) = 0, 'presence follows the same rule');
select t.login('alice');
select t.ok(t.n($$select 1 from public.solutions where username = 'bob'$$) = 0, 'alice loses bob immediately');
select t.ok((public.friend_request('bob')->>'status') = 'requested', 'alice asks bob again after being removed');
select t.login('bob'); select public.friend_respond('alice', true);
select t.login('alice'); select t.ok(t.n($$select 1 from public.solutions where username = 'bob'$$) = 1, 'restored once bob accepts again');
select t.ok((public.friend_remove('carol')->>'removed')::int = 1, 'alice unfriends carol');
select t.ok(t.n($$select 1 from public.solutions where username = 'Carol'$$) = 0, 'alice loses carol');
select t.login('carol'); select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 0, 'and carol loses alice');
select t.login('alice');
select t.ok((public.friend_remove('dave')->>'removed')::int = 0, 'alice cannot "remove" a request dave sent her (use decline)');
select t.login('dave'); select t.ok((public.friend_remove('bob')->>'removed')::int = 1, 'dave cancels his own pending request to bob');
select t.login('bob');  select t.denied($$select public.friend_respond('dave', true)$$, 'no_such_request', 'a cancelled request can no longer be accepted');

\echo '== 10. Declining =='
select t.login('alice'); select t.ok((public.friend_respond('dave', false)->>'status') = 'declined', 'alice declines dave');
select t.login('dave');
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 0, 'dave gets nothing');
select t.ok((select count(*) from json_array_elements(public.friend_list()->'outgoing') o where o->>'username' ilike 'alice') = 0, 'the declined request drops off dave''s list');
select t.ok((public.friend_request('alice')->>'status') = 'requested', 'asking again returns the normal reply (the decline is not revealed)...');
select t.login('alice'); select t.ok((public.lcf_whoami()->>'incoming')::int = 0, '...but alice is not pestered: still no incoming request');
select t.ok((public.friend_request('dave')->>'status') = 'requested', 'alice changes her mind and asks dave: reopens as a request');
select t.login('dave'); select public.friend_respond('alice', true);
select t.ok(t.n($$select 1 from public.solutions where username = 'alice'$$) = 2, 'dave sees alice after accepting');
select t.login('alice'); select t.ok(t.n($$select 1 from public.solutions where username = 'dave'$$) = 1, 'alice sees dave');

\echo '== 11. Input hygiene and abuse limits =='
select t.login('alice');
select t.denied($$select public.friend_request('bad name!')$$, 'invalid_username', 'invalid usernames rejected');
select t.denied($$select public.friend_request('Alice')$$, 'cannot_add_self', 'cannot add yourself (case-insensitive)');
select t.denied($$select public.friend_request('nobody_yet')$$, 'user_not_found', 'requests only go to usernames that exist (nothing can wait for a name someone registers later)');
-- flood: 20 new requests per hour, 50 waiting at most
select t.root();
insert into auth.users(id) select gen_random_uuid() from generate_series(1, 190);
insert into public.profiles(user_id, handle)
  select u.id, 'flood' || (((row_number() over ())::int - 1) / 31 + 1) || '_' || (((row_number() over ())::int - 1) % 31 + 1)
    from (select id from auth.users order by id desc limit 186) u;
create or replace function t.flood() returns text language plpgsql as $$
declare i int; round_ int; last text := 'none';
begin
  for round_ in 1..6 loop
    for i in 1..31 loop
      begin perform public.friend_request('flood' || round_ || '_' || i);
      exception when others then
        if sqlerrm ~ 'too_many_pending' then return 'too_many_pending'; end if;
        if sqlerrm ~ 'rate_limited' then last := 'rate_limited'; exit; end if;
        return sqlerrm;
      end;
    end loop;
    if round_ = 1 then
      if last <> 'rate_limited' then return 'never rate limited'; end if;
      perform set_config('lcf.saw_rate', '1', false);
    end if;
    perform set_config('role', 'postgres', false);
    update public.friend_links set created_at = now() - interval '2 hours' where requested_by = 'carol';
    perform t.login('carol');
  end loop;
  return 'no cap reached';
end $$;
grant execute on function t.flood() to authenticated;
select t.login('carol');
select t.ok(t.flood() = 'too_many_pending', 'requests are rate limited (20/hour) and capped (50 waiting)');
select t.ok(current_setting('lcf.saw_rate') = '1', 'the hourly rate limit triggered first');

\echo '== 11b. Friendship rows can only change through the functions =='
select t.login('bob');
select t.denied($$update public.friend_links set status = 'accepted'$$, 'permission denied', 'bob cannot flip a row to accepted');
select t.denied($$insert into public.friend_links(user_lo,user_hi,requested_by,status) values ('bob','eve','bob','accepted')$$, 'permission denied', 'bob cannot insert an accepted friendship');
select t.root();

\echo '== 12. Deleting an account removes its friendships (no inherited friends) =='
select t.root();
select t.ok((select count(*) from public.friend_links where 'dave' in (user_lo,user_hi) and status = 'accepted') = 1, 'dave and alice are friends');
delete from auth.users where id = t.uid('dave');
select t.ok((select count(*) from public.friend_links where 'dave' in (user_lo,user_hi)) = 0, 'deleting the account deleted its friendships');
select t.ok((select count(*) from public.solutions where username = 'dave') = 0, 'and its solutions');
select t.login('eve'); select public.lcf_claim_handle('dave');
select t.ok(t.n($$select 1 from public.solutions where username <> 'dave'$$) = 0, 'a new account that registers the freed username starts with no friends and sees nobody');
select t.login('alice'); select t.ok(t.n($$select 1 from public.solutions where username = 'dave'$$) = 0, 'and alice does not see the new "dave" either');
select t.root();
\echo 'ALL TESTS PASSED'
