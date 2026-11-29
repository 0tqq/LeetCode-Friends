-- Attach OLD solutions (shared before v1.8.1 under free-text names like "Alex") to the new accounts.
-- Run this in the Supabase SQL Editor AFTER your friends have created their accounts in the extension.
-- Only names whose username already exists are changed; run it again later for the rest. Safe to re-run.

-- ===== PART 1: EDIT THIS LIST: old name  ->  the username they chose in the extension =====
create temp table name_map (old_name text, handle text);
insert into name_map (old_name, handle) values
  ('Alex', 'alex_lc'),
  ('Sam',  'sam123');
-- ===== PART 2: apply =====
update public.solutions s
   set username = p.handle, owner_id = p.user_id
  from name_map m join public.profiles p on lower(p.handle) = lower(m.handle)
 where s.owner_id is null and lower(s.username) = lower(m.old_name)
   and not exists (select 1 from public.solutions x where x.slug = s.slug and lower(x.username) = lower(p.handle));

update public.presence s
   set username = p.handle, owner_id = p.user_id
  from name_map m join public.profiles p on lower(p.handle) = lower(m.handle)
 where s.owner_id is null and lower(s.username) = lower(m.old_name)
   and not exists (select 1 from public.presence x where lower(x.username) = lower(p.handle));

update public.contest_stats s
   set username = p.handle, owner_id = p.user_id
  from name_map m join public.profiles p on lower(p.handle) = lower(m.handle)
 where s.owner_id is null and lower(s.username) = lower(m.old_name)
   and not exists (select 1 from public.contest_stats x where lower(x.username) = lower(p.handle));
-- ===== PART 3: what is still unclaimed (hidden from everyone) =====
select username, count(*) as solutions from public.solutions where owner_id is null group by 1 order by 1;
-- When everything you want is mapped, the leftovers can be deleted:
--   delete from public.solutions where owner_id is null;
--   delete from public.presence where owner_id is null;
--   delete from public.contest_stats where owner_id is null;
