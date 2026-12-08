-- Disko: sample reviews so the prototype doesn't look empty.
--
-- Creates 5 sample accounts (emails end in @sample.disko.host, which no
-- one can sign in to) and 15 rated sets across Miami, Brooklyn and LA.
-- Safe to run more than once: it only adds what's missing and never deletes.
-- Run supabase/schema.sql first.
--
-- To remove ALL sample data later (do this before a real launch), run
-- the REMOVE block at the bottom on its own.

-- ---------- sample accounts ----------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  u.id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  u.email, '', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('username', u.username, 'name', u.username),
  now() - interval '60 days', now(),
  '', '', '', ''
from (values
  ('5a000000-0000-4000-8000-000000000001', 'maya@sample.disko.host',   'maya.wav'),
  ('5a000000-0000-4000-8000-000000000002', 'jordan@sample.disko.host', 'jordanspins'),
  ('5a000000-0000-4000-8000-000000000003', 'priya@sample.disko.host',  'priya_afters'),
  ('5a000000-0000-4000-8000-000000000004', 'leo@sample.disko.host',    'leo.lowend'),
  ('5a000000-0000-4000-8000-000000000005', 'sam@sample.disko.host',    'samrave')
) as u(id, email, username)
on conflict (id) do nothing;

-- Cities, so "near you" sorting has something to work with.
update public.profiles p set city = c.city
from (values
  ('5a000000-0000-4000-8000-000000000001', 'Miami, FL'),
  ('5a000000-0000-4000-8000-000000000002', 'Brooklyn, NY'),
  ('5a000000-0000-4000-8000-000000000003', 'Brooklyn, NY'),
  ('5a000000-0000-4000-8000-000000000004', 'Los Angeles, CA'),
  ('5a000000-0000-4000-8000-000000000005', 'Miami, FL')
) as c(id, city)
where p.id = c.id::uuid;

-- ---------- 15 sample sets ----------
-- Only adds sets that aren't there yet; never deletes anything.

insert into public.logs (user_id, artist, event, date, bucket, score, venue_bucket, venue_score, note, created_at)
select u.id::uuid, l.artist, l.event, l.d::date, l.bucket, l.score, l.vb, l.vs, l.note,
       l.d::date + time '23:30' + (l.n || ' minutes')::interval
from (values
  -- maya.wav (Miami)
  ('5a000000-0000-4000-8000-000000000001', 'Fisher', 'Club Space, Miami, FL', '2026-11-29', 'loved', 9.2, 'loved', 8.8,
   'Terrace at sunrise, Losing It at 7am. Nothing tops this.', 1),
  ('5a000000-0000-4000-8000-000000000001', 'Chris Lake', 'Club Space, Miami, FL', '2026-11-14', 'loved', 8.4, 'loved', 8.6,
   'Rolled through tech house for four hours straight. Crowd never let up.', 2),
  ('5a000000-0000-4000-8000-000000000001', 'Black Coffee', 'E11EVEN, Miami, FL', '2026-10-25', 'good', 6.4, 'good', 5.2,
   'Beautiful selection but the room was way too packed to dance.', 3),
  -- jordanspins (Brooklyn)
  ('5a000000-0000-4000-8000-000000000002', 'Four Tet', 'Brooklyn Mirage, Brooklyn, NY', '2026-11-22', 'loved', 9.5, 'loved', 8.1,
   'Three hour set that went everywhere. Best night of the year.', 4),
  ('5a000000-0000-4000-8000-000000000002', 'Peggy Gou', 'Brooklyn Mirage, Brooklyn, NY', '2026-10-18', 'good', 6.1, 'loved', 7.9,
   'Fun and bouncy, a little too many edits of songs I already know.', 5),
  ('5a000000-0000-4000-8000-000000000002', 'Charlotte de Witte', 'Knockdown Center, Queens, NY', '2026-11-08', 'loved', 8.9, 'good', 6.8,
   'Relentless. Sound system was a monster.', 6),
  -- priya_afters (Brooklyn)
  ('5a000000-0000-4000-8000-000000000003', 'Prospa', 'Output, Brooklyn, NY', '2026-11-19', 'loved', 8.7, 'good', 6.5,
   'Rave piano all night. Went in tired, left buzzing.', 7),
  ('5a000000-0000-4000-8000-000000000003', 'Keinemusik', 'Brooklyn Mirage, Brooklyn, NY', '2026-09-27', 'good', 5.8, 'loved', 7.6,
   'Gorgeous production, but it felt like the same groove for hours.', 8),
  ('5a000000-0000-4000-8000-000000000003', 'Skrillex', 'Knockdown Center, Queens, NY', '2026-12-05', 'loved', 9.0, 'good', 6.9,
   'Surprise B2B with Four Tet for the last hour. Unreal.', 9),
  -- leo.lowend (LA)
  ('5a000000-0000-4000-8000-000000000004', 'Eric Prydz', 'Hollywood Palladium, Los Angeles, CA', '2026-11-01', 'loved', 9.3, 'loved', 7.7,
   'HOLO is a different planet. Opus at the end got me.', 10),
  ('5a000000-0000-4000-8000-000000000004', 'Sammy Virji', 'Exchange LA, Los Angeles, CA', '2026-10-11', 'loved', 8.2, 'good', 5.9,
   'UKG heaven. Every drop landed.', 11),
  ('5a000000-0000-4000-8000-000000000004', 'Dom Dolla', 'Shrine Expo Hall, Los Angeles, CA', '2026-11-15', 'good', 5.5, 'not', 3.4,
   'Good tunes, terrible sound up front. Lines took forever.', 12),
  -- samrave (Miami)
  ('5a000000-0000-4000-8000-000000000005', 'Carl Cox', 'Club Space, Miami, FL', '2026-11-29', 'loved', 9.6, 'loved', 9.0,
   'Played 6 hours and still looked like he was having the most fun in the room.', 13),
  ('5a000000-0000-4000-8000-000000000005', 'John Summit', 'Factory Town, Miami, FL', '2026-10-31', 'good', 6.6, 'good', 6.2,
   'Halloween party energy was huge, set itself was pretty safe.', 14),
  ('5a000000-0000-4000-8000-000000000005', 'Tale Of Us', 'Ultra Music Festival, Miami, FL', '2026-03-28', 'not', 3.2, 'good', 6.0,
   'Too moody for a 4pm main stage slot. Lost the crowd early.', 15)
) as l(uid, artist, event, d, bucket, score, vb, vs, note, n)
join (select id::text as id from auth.users) u on u.id = l.uid
where not exists (
  select 1 from public.logs x
  where x.user_id = u.id::uuid and x.artist = l.artist and x.date = l.d::date
);

-- ---------- photos on 9 of the sample sets ----------
-- The photos ship with the app (public/samples), so nothing is uploaded.
-- Only touches sets that belong to the 5 sample accounts above.
update public.logs l set media_paths = m.paths
from (values
  ('5a000000-0000-4000-8000-000000000001', 'Fisher',             array['/samples/hearts.jpg']),
  ('5a000000-0000-4000-8000-000000000001', 'Chris Lake',         array['/samples/dj-booth.jpg']),
  ('5a000000-0000-4000-8000-000000000002', 'Four Tet',           array['/samples/stage-glow.jpg', '/samples/hands-up.jpg']),
  ('5a000000-0000-4000-8000-000000000002', 'Charlotte de Witte', array['/samples/purple-lights.jpg']),
  ('5a000000-0000-4000-8000-000000000003', 'Prospa',             array['/samples/warehouse.jpg']),
  ('5a000000-0000-4000-8000-000000000003', 'Skrillex',           array['/samples/confetti-blue.jpg']),
  ('5a000000-0000-4000-8000-000000000004', 'Eric Prydz',         array['/samples/lasers.jpg']),
  ('5a000000-0000-4000-8000-000000000005', 'Carl Cox',           array['/samples/confetti-night.jpg']),
  ('5a000000-0000-4000-8000-000000000005', 'Tale Of Us',         array['/samples/festival-stage.jpg'])
) as m(uid, artist, paths)
where l.user_id = m.uid::uuid and l.artist = m.artist;

-- ============================================================
-- REMOVE all sample data (run this block on its own when you want it gone).
-- Deleting the accounts also deletes their profiles and sets.
-- ============================================================
-- delete from auth.users where email like '%@sample.disko.host';
