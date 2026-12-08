-- Disko: find and remove inappropriate content that was posted before the
-- filter existed. Run supabase/schema.sql first (it adds disko_flagged()).
--
-- STEP 1 — look before deleting. Run this block on its own and read the
-- results; each row says where it was found.
select 'review' as kind, id::text,
       concat_ws(' | ', artist || ' @ ' || event, note, 'with: ' || with_who) as text
  from public.logs
  where public.disko_flagged(note) or public.disko_flagged(with_who)
     or public.disko_flagged(artist) or public.disko_flagged(event)
union all
select 'comment', id::text, body from public.log_comments where public.disko_flagged(body)
union all
select 'username', id::text, username from public.profiles
  where public.disko_flagged_name(username) or public.disko_flagged_name(display_name)
union all
select 'crew', id::text, name from public.crews where public.disko_flagged_name(name);

-- STEP 2 — clean up. Run this block after checking step 1.
begin;
-- Sets whose artist or venue itself is abusive: remove the whole set.
delete from public.logs where public.disko_flagged(artist) or public.disko_flagged(event);
-- Otherwise keep the rating, drop just the bad note / "who were you with".
update public.logs
  set note = case when public.disko_flagged(note) then null else note end,
      with_who = case when public.disko_flagged(with_who) then null else with_who end
  where public.disko_flagged(note) or public.disko_flagged(with_who);
delete from public.log_comments where public.disko_flagged(body);
-- Rename abusive usernames to a neutral one (they can pick a new one).
update public.profiles
  set username = 'user_' || left(replace(id::text, '-', ''), 8),
      display_name = 'user_' || left(replace(id::text, '-', ''), 8)
  where public.disko_flagged_name(username) or public.disko_flagged_name(display_name);
update public.crews set name = 'Crew' where public.disko_flagged_name(name);
commit;
