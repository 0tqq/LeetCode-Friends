-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run

create table if not exists public.solutions (
  id          bigint generated always as identity primary key,
  slug        text not null,                 -- e.g. "two-sum"
  username    text not null,                 -- friend's name
  language    text,
  code        text not null,
  updated_at  timestamptz not null default now(),
  unique (slug, username)                    -- one solution per friend per problem (re-sharing overwrites)
);

create index if not exists solutions_slug_idx on public.solutions (slug);

alter table public.solutions enable row level security;

-- Anyone holding the anon key (i.e. your friend group) can read/write.
-- (V1 policies; dropped again by the V1.8.1 section below. Drop-first keeps this file re-runnable.)
drop policy if exists "friends read"   on public.solutions;
drop policy if exists "friends insert" on public.solutions;
drop policy if exists "friends update" on public.solutions;
create policy "friends read"   on public.solutions for select to anon using (true);
create policy "friends insert" on public.solutions for insert to anon with check (true);
create policy "friends update" on public.solutions for update to anon using (true) with check (true);

-- ---------- V1.1 migration (safe to re-run) ----------
-- LeetCode submission id of the stored solution: lets the extension skip a submission it already shared.
alter table public.solutions add column if not exists submission_id bigint;
-- Profile picture column used by the extension (a no-op if you already added it).
alter table public.solutions add column if not exists avatar_url text;

-- ---------- V1.3 migration (optional, safe to re-run) ----------
-- Speeds up the per-friend profile-picture lookup used by the /problemset/ badges.
create index if not exists solutions_username_idx on public.solutions (username, updated_at desc);

-- ---------- V1.4 migration (safe to re-run) ----------
-- Profile pictures are now resized to ~256px by the extension (typically 10-40 KB). This cap stops anything
-- oversized from being stored. NOT VALID = existing rows are left alone; only new/updated rows are checked.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'solutions_avatar_size') then
    alter table public.solutions
      add constraint solutions_avatar_size check (avatar_url is null or length(avatar_url) <= 300000) not valid;
  end if;
end $$;

-- ---------- V1.5 migration (safe to re-run) ----------
-- One row per friend: when they were last active. last_seen is stamped by the database, never by a client clock.
create table if not exists public.presence (
  username  text primary key,
  last_seen timestamptz not null default now()
);

create or replace function public.presence_touch() returns trigger
language plpgsql as $$
begin
  new.last_seen := now();
  return new;
end $$;

drop trigger if exists presence_touch on public.presence;
create trigger presence_touch before insert or update on public.presence
  for each row execute function public.presence_touch();

alter table public.presence enable row level security;
drop policy if exists "friends read presence"   on public.presence;
drop policy if exists "friends insert presence" on public.presence;
drop policy if exists "friends update presence" on public.presence;
drop policy if exists "friends delete presence" on public.presence;
create policy "friends read presence"   on public.presence for select to anon using (true);
create policy "friends insert presence" on public.presence for insert to anon with check (true);
create policy "friends update presence" on public.presence for update to anon using (true) with check (true);
create policy "friends delete presence" on public.presence for delete to anon using (true);

-- ---------- V1.6 migration (safe to re-run) ----------
-- Leaderboard "Contest" tab. Each friend's own extension reads THEIR OWN contest rating from LeetCode and stores it here
-- (about once every 6 hours). Nothing is guessed: a friend with no row simply shows "no contest data".
-- updated_at is stamped by the database, never by a client clock.
create table if not exists public.contest_stats (
  username        text primary key,
  rating          numeric,
  attended        integer,
  global_ranking  integer,
  top_percentage  numeric,
  updated_at      timestamptz not null default now()
);

create or replace function public.contest_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists contest_touch on public.contest_stats;
create trigger contest_touch before insert or update on public.contest_stats
  for each row execute function public.contest_touch();

alter table public.contest_stats enable row level security;
drop policy if exists "friends read contest"   on public.contest_stats;
drop policy if exists "friends insert contest" on public.contest_stats;
drop policy if exists "friends update contest" on public.contest_stats;
drop policy if exists "friends delete contest" on public.contest_stats;
create policy "friends read contest"   on public.contest_stats for select to anon using (true);
create policy "friends insert contest" on public.contest_stats for insert to anon with check (true);
create policy "friends update contest" on public.contest_stats for update to anon using (true) with check (true);
create policy "friends delete contest" on public.contest_stats for delete to anon using (true);


-- =====================================================================================================================
-- ---------- V1.8.1 migration: accounts + friends-only solution privacy (safe to re-run) ----------
-- PREREQUISITES (Supabase dashboard):
--   * Authentication -> Sign In / Providers -> Email: keep ENABLED and turn OFF "Confirm email"
--     (otherwise every sign-up waits for a confirmation e-mail, and Supabase's built-in mailer only sends a few per hour).
--   * Anonymous sign-ins are NOT needed any more (you can leave them off).
-- WARNING: this removes ALL anonymous (anon-key) access. Extension versions older than 1.8.1 stop working (by design).
-- Upgrading from an earlier 1.8.1 draft (LeetCode verification / following-followers sync) is handled below.
--
-- Model, in plain words:
--   1. Each person creates an ACCOUNT in the extension (e-mail + password handled by Supabase Auth) and picks a unique
--      username ("handle"). The handle is stamped on everything they share by the DATABASE, so nobody can post as
--      someone else's handle.
--   2. Friendship is made inside the extension: A sends a request to B's handle, and only B can accept it.
--   3. Row Level Security lets you read a row only if it's yours or its owner is an accepted friend.
-- =====================================================================================================================

-- ---- clean up the earlier drafts (LeetCode following/followers sync, ReadMe verification) ----
drop function if exists public.sync_relationships(text[], text[]);
drop table    if exists public.follow_attestations;
drop function if exists public.lcf_ttl();

-- ---- profiles: one handle per account ----
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  handle      text not null check (handle ~ '^[A-Za-z0-9_.-]{3,40}$'),
  created_at  timestamptz not null default now()
);
create unique index if not exists profiles_handle_uq on public.profiles (lower(handle));

-- keep people who already verified under the previous draft (their LeetCode name becomes their handle)
do $$ begin
  if to_regclass('public.lc_identities') is not null then
    insert into public.profiles (user_id, handle, created_at)
      select user_id, lc_username, verified_at from public.lc_identities
       where lc_username ~ '^[A-Za-z0-9_.-]{3,40}$'
    on conflict do nothing;
  end if;
end $$;
drop function if exists public.lcf_new_challenge(text);
drop function if exists public.lcf_my_challenge();
drop function if exists public.lcf_bind_identity(uuid, text, text);
drop table    if exists public.lc_challenges;
drop table    if exists public.lc_identities;

-- ---- friendships: one row per pair of people (handles lower-cased, user_lo < user_hi) ----
-- status: pending (waiting for the OTHER person), accepted, declined (the receiver said no; the sender is not told).
create table if not exists public.friend_links (
  user_lo       text not null,
  user_hi       text not null,
  requested_by  text not null,
  status        text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  primary key (user_lo, user_hi),
  check (user_lo < user_hi),
  check (requested_by in (user_lo, user_hi))
);
create index if not exists friend_links_hi_idx on public.friend_links (user_hi);

-- ---- ownership columns on existing tables ----
alter table public.solutions     add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.presence      add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.contest_stats add column if not exists owner_id uuid references auth.users(id) on delete cascade;
create index if not exists solutions_owner_idx on public.solutions (owner_id);
create index if not exists presence_owner_idx on public.presence (owner_id);
create index if not exists contest_owner_idx on public.contest_stats (owner_id);

-- Internal tables: no client access at all (only the SECURITY DEFINER functions below touch them).
alter table public.profiles     enable row level security;
alter table public.friend_links enable row level security;
revoke all on public.profiles, public.friend_links from anon, authenticated;

-- ---- helpers (SECURITY DEFINER so RLS policies can use them without exposing the internal tables) ----
create or replace function public.lcf_me() returns text
language sql stable security definer set search_path = public as $$
  select lower(handle) from public.profiles where user_id = auth.uid()
$$;

-- Handles of the caller's ACCEPTED friends. Removing a friendship deletes the row, so access ends immediately.
create or replace function public.lcf_friend_names() returns setof text
language sql stable security definer set search_path = public as $$
  with me as (select public.lcf_me() as u)
  select case when f.user_lo = me.u then f.user_hi else f.user_lo end
    from public.friend_links f, me
   where me.u is not null and f.status = 'accepted' and me.u in (f.user_lo, f.user_hi)
$$;

-- user ids of those friends (only friends who have a profile).
create or replace function public.lcf_friend_uids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.user_id from public.profiles p
   where lower(p.handle) in (select public.lcf_friend_names())
$$;

-- ---- who am I (for the UI) ----
create or replace function public.lcf_whoami() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select json_build_object('handle', p.handle,
                              'friends',  (select count(*) from public.lcf_friend_names()),
                              'incoming', (select count(*) from public.friend_links f
                                            where f.status = 'pending' and f.requested_by <> lower(p.handle)
                                              and lower(p.handle) in (f.user_lo, f.user_hi)))
       from public.profiles p where p.user_id = auth.uid()),
    json_build_object('handle', null))
$$;

-- ---- choose a username (once per account) ----
-- Needs a real account (not an anonymous session). A name that still belongs to OLD, unclaimed rows from before 1.8.1
-- is reserved: pick another handle and the owner of the project maps the old rows to it (see README).
create or replace function public.lcf_claim_handle(p_handle text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); h text := btrim(coalesce(p_handle, ''));
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'account_required' using errcode = '42501'; end if;
  if h !~ '^[A-Za-z0-9_.-]{3,30}$' then raise exception 'invalid_handle' using errcode = '22023'; end if;
  if exists (select 1 from public.profiles where user_id = uid) then raise exception 'already_has_handle' using errcode = '22023'; end if;
  if exists (select 1 from public.solutions     where owner_id is null and lower(username) = lower(h))
  or exists (select 1 from public.presence      where owner_id is null and lower(username) = lower(h))
  or exists (select 1 from public.contest_stats where owner_id is null and lower(username) = lower(h)) then
    raise exception 'name_reserved' using errcode = '42501';
  end if;
  begin
    insert into public.profiles (user_id, handle) values (uid, h);
  exception when unique_violation then
    raise exception 'handle_taken' using errcode = '23505';
  end;
  return json_build_object('handle', h);
end $$;

-- ---- friend requests ----
-- All of these act as the signed-in caller (auth.uid() -> profiles). Only the person a request is addressed to can
-- accept it, so nobody can make themselves someone's friend.
create or replace function public.lcf_pair(a text, b text, out lo text, out hi text)
language sql immutable as $$ select least(a, b), greatest(a, b) $$;

create or replace function public.friend_request(p_username text) returns json
language plpgsql security definer set search_path = public as $$
declare
  me text := public.lcf_me();
  other text := lower(btrim(coalesce(p_username, '')));
  lo text; hi text; f public.friend_links;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if me is null then raise exception 'no_handle' using errcode = '42501'; end if;
  if other !~ '^[a-z0-9_.-]{1,40}$' then raise exception 'invalid_username' using errcode = '22023'; end if;
  if other = me then raise exception 'cannot_add_self' using errcode = '22023'; end if;
  -- Requests go only to usernames that exist, so a request can never be waiting for a name someone else registers later.
  if not exists (select 1 from public.profiles where lower(handle) = other) then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  select p.lo, p.hi into lo, hi from public.lcf_pair(me, other) p;

  select * into f from public.friend_links where user_lo = lo and user_hi = hi for update;
  if found then
    if f.status = 'accepted' then return json_build_object('status', 'already_friends'); end if;
    if f.status = 'pending' and f.requested_by = me then return json_build_object('status', 'already_requested'); end if;
    if f.status = 'pending' then      -- they already asked me: asking back means yes
      update public.friend_links set status = 'accepted', responded_at = now() where user_lo = lo and user_hi = hi;
      return json_build_object('status', 'accepted');
    end if;
    -- declined
    if f.requested_by = me then
      return json_build_object('status', 'requested');     -- they declined me earlier: same reply as a normal request (not revealed)
    end if;
    update public.friend_links set requested_by = me, status = 'pending', created_at = now(), responded_at = null
     where user_lo = lo and user_hi = hi;                  -- I declined them earlier but now I'm asking: reopen
    return json_build_object('status', 'requested');
  end if;

  if (select count(*) from public.friend_links where requested_by = me and status = 'pending') >= 50 then
    raise exception 'too_many_pending' using errcode = '54000';
  end if;
  if (select count(*) from public.friend_links where requested_by = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  insert into public.friend_links (user_lo, user_hi, requested_by, status) values (lo, hi, me, 'pending');
  return json_build_object('status', 'requested');
end $$;

create or replace function public.friend_respond(p_username text, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare me text := public.lcf_me(); other text := lower(btrim(coalesce(p_username, ''))); lo text; hi text; n int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if me is null then raise exception 'no_handle' using errcode = '42501'; end if;
  select p.lo, p.hi into lo, hi from public.lcf_pair(me, other) p;
  -- only a PENDING request that the OTHER person sent can be answered (never one I sent myself)
  update public.friend_links
     set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where user_lo = lo and user_hi = hi and status = 'pending' and requested_by = other and other <> me;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no_such_request' using errcode = 'P0002'; end if;
  return json_build_object('status', case when p_accept then 'accepted' else 'declined' end);
end $$;

-- Unfriend, or cancel a request I sent. A request addressed to me is removed with friend_respond(false) instead.
create or replace function public.friend_remove(p_username text) returns json
language plpgsql security definer set search_path = public as $$
declare me text := public.lcf_me(); other text := lower(btrim(coalesce(p_username, ''))); lo text; hi text; n int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if me is null then raise exception 'no_handle' using errcode = '42501'; end if;
  select p.lo, p.hi into lo, hi from public.lcf_pair(me, other) p;
  delete from public.friend_links
   where user_lo = lo and user_hi = hi and other <> me
     and (status = 'accepted' or (status = 'pending' and requested_by = me));
  get diagnostics n = row_count;
  return json_build_object('removed', n);
end $$;

-- My friends, requests addressed to me, and requests I sent that are still waiting. A declined request simply drops off
-- the sender's list; asking again after a decline is silently ignored (the receiver is not pestered).
create or replace function public.friend_list() returns json
language plpgsql stable security definer set search_path = public as $$
declare me text := public.lcf_me();
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if me is null then raise exception 'no_handle' using errcode = '42501'; end if;
  return json_build_object(
    'friends', coalesce((select json_agg(json_build_object('username', coalesce(i.handle, o.name), 'since', f.responded_at) order by o.name)
        from public.friend_links f
        cross join lateral (select case when f.user_lo = me then f.user_hi else f.user_lo end as name) o
        left join public.profiles i on lower(i.handle) = o.name
       where f.status = 'accepted' and me in (f.user_lo, f.user_hi)), '[]'::json),
    'incoming', coalesce((select json_agg(json_build_object('username', coalesce(i.handle, o.name), 'at', f.created_at) order by f.created_at)
        from public.friend_links f
        cross join lateral (select case when f.user_lo = me then f.user_hi else f.user_lo end as name) o
        left join public.profiles i on lower(i.handle) = o.name
       where f.status = 'pending' and f.requested_by <> me and me in (f.user_lo, f.user_hi)), '[]'::json),
    'outgoing', coalesce((select json_agg(json_build_object('username', coalesce(i.handle, o.name), 'at', f.created_at) order by f.created_at)
        from public.friend_links f
        cross join lateral (select case when f.user_lo = me then f.user_hi else f.user_lo end as name) o
        left join public.profiles i on lower(i.handle) = o.name
       where f.status = 'pending' and f.requested_by = me), '[]'::json));
end $$;

-- When an account is deleted, its friendships go with it, so a username that is registered again later starts with no friends.
create or replace function public.lcf_profile_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.friend_links where lower(old.handle) in (user_lo, user_hi);
  return old;
end $$;
drop trigger if exists profiles_cleanup on public.profiles;
create trigger profiles_cleanup after delete on public.profiles
  for each row execute function public.lcf_profile_cleanup();

-- ---- triggers: ownership and username are set by the DATABASE for client requests ----
create or replace function public.lcf_owner_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); h text;
begin
  if uid is null then return new; end if;                         -- internal / SQL-editor maintenance
  if tg_op = 'INSERT' then
    select handle into h from public.profiles where user_id = uid;
    if h is null then raise exception 'no_handle' using errcode = '42501'; end if;
    new.owner_id := uid;
    new.username := h;
  else
    new.owner_id := old.owner_id;
    new.username := old.username;
  end if;
  return new;
end $$;

drop trigger if exists solutions_owner_stamp on public.solutions;
create trigger solutions_owner_stamp before insert or update on public.solutions
  for each row execute function public.lcf_owner_stamp();
drop trigger if exists presence_owner_stamp on public.presence;
create trigger presence_owner_stamp before insert or update on public.presence
  for each row execute function public.lcf_owner_stamp();
drop trigger if exists contest_owner_stamp on public.contest_stats;
create trigger contest_owner_stamp before insert or update on public.contest_stats
  for each row execute function public.lcf_owner_stamp();
-- NOTE: BEFORE triggers on presence/contest_stats are named so they fire before the older *_touch triggers (alphabetical).

-- ---- lock the door: remove EVERY anonymous policy and privilege, then add owner/friend policies ----
drop policy if exists "friends read"   on public.solutions;
drop policy if exists "friends insert" on public.solutions;
drop policy if exists "friends update" on public.solutions;
drop policy if exists "friends read presence"   on public.presence;
drop policy if exists "friends insert presence" on public.presence;
drop policy if exists "friends update presence" on public.presence;
drop policy if exists "friends delete presence" on public.presence;
drop policy if exists "friends read contest"   on public.contest_stats;
drop policy if exists "friends insert contest" on public.contest_stats;
drop policy if exists "friends update contest" on public.contest_stats;
drop policy if exists "friends delete contest" on public.contest_stats;

revoke all on public.solutions, public.presence, public.contest_stats from anon;
grant select, insert, update on public.solutions to authenticated;
grant select, insert, update, delete on public.presence, public.contest_stats to authenticated;
grant usage, select on all sequences in schema public to authenticated;

drop policy if exists "v181 solutions select" on public.solutions;
drop policy if exists "v181 solutions insert" on public.solutions;
drop policy if exists "v181 solutions update" on public.solutions;
create policy "v181 solutions select" on public.solutions for select to authenticated
  using (owner_id = (select auth.uid()) or owner_id in (select public.lcf_friend_uids()));
create policy "v181 solutions insert" on public.solutions for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "v181 solutions update" on public.solutions for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists "v181 presence select" on public.presence;
drop policy if exists "v181 presence insert" on public.presence;
drop policy if exists "v181 presence update" on public.presence;
drop policy if exists "v181 presence delete" on public.presence;
create policy "v181 presence select" on public.presence for select to authenticated
  using (owner_id = (select auth.uid()) or owner_id in (select public.lcf_friend_uids()));
create policy "v181 presence insert" on public.presence for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "v181 presence update" on public.presence for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "v181 presence delete" on public.presence for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "v181 contest select" on public.contest_stats;
drop policy if exists "v181 contest insert" on public.contest_stats;
drop policy if exists "v181 contest update" on public.contest_stats;
drop policy if exists "v181 contest delete" on public.contest_stats;
create policy "v181 contest select" on public.contest_stats for select to authenticated
  using (owner_id = (select auth.uid()) or owner_id in (select public.lcf_friend_uids()));
create policy "v181 contest insert" on public.contest_stats for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "v181 contest update" on public.contest_stats for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "v181 contest delete" on public.contest_stats for delete to authenticated using (owner_id = (select auth.uid()));

-- ---- function privileges: nothing callable by anon ----
revoke all on function public.lcf_me(), public.lcf_friend_names(), public.lcf_friend_uids(), public.lcf_whoami(),
  public.lcf_claim_handle(text),
  public.friend_request(text), public.friend_respond(text, boolean), public.friend_remove(text), public.friend_list(),
  public.lcf_pair(text, text), public.lcf_owner_stamp(), public.lcf_profile_cleanup() from public, anon, authenticated;
grant execute on function public.lcf_me(), public.lcf_friend_names(), public.lcf_friend_uids(), public.lcf_whoami(),
  public.lcf_claim_handle(text),
  public.friend_request(text), public.friend_respond(text, boolean), public.friend_remove(text), public.friend_list() to authenticated;
