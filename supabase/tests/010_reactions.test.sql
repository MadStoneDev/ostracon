-- Tests for supabase/migrations/010_reactions.sql. Run by scripts/test-db.sh
-- after 010 has been applied twice (and 010_reactions.pre.sql before it).
\set ON_ERROR_STOP on
\set QUIET on

CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: %', label;
  END IF;
  RAISE NOTICE 'ok - %', label;
END $$;

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', uid, false),
         set_config('request.jwt.claims',
           json_build_object('sub', uid, 'role', 'authenticated')::text, false);
$$;

CREATE FUNCTION pg_temp.fails(sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

\set PV '''f1f1f1f1-0000-0000-0000-0000000010a1'''
\set PT '''f1f1f1f1-0000-0000-0000-0000000010a2'''
\set PN '''f1f1f1f1-0000-0000-0000-0000000010a3'''
\set PR '''aaaaaaaa-0000-0000-0000-000000010aa2'''

-- ===========================================================================
-- 0. Carry-over (fixture in 010_reactions.pre.sql; 010 ran twice)
-- ===========================================================================
SELECT FROM pg_temp.ok(
  (SELECT reaction_key FROM fragment_reactions WHERE fragment_id = :PV AND user_id = :PR) = 'vent.hug'
  AND (SELECT reaction_key FROM fragment_reactions WHERE fragment_id = :PT AND user_id = :PR) = 'story.loved_it'
  AND (SELECT reaction_key FROM fragment_reactions WHERE fragment_id = :PN AND user_id = :PR) = 'after_dark.into_it',
  'carry-over: each like becomes the heart of its post''s set');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_reactions WHERE user_id = :PR) = 3
  AND (SELECT bool_and(reaction_set = split_part(reaction_key, '.', 1)) FROM fragment_reactions),
  'carry-over: nothing lost or added; reaction_set follows the key');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reaction_types WHERE emoji IS NOT NULL)
  AND EXISTS (SELECT 1 FROM fragment_reaction_types WHERE id = 'daa3148f-b839-4a06-8bb8-319bfe14a5cd'),
  'no emoji: the comment like stays, without one');
SELECT FROM pg_temp.ok(
  reaction_set_for('vent', false) = 'vent' AND reaction_set_for('thread', false) = 'story'
  AND reaction_set_for('story', false) = 'story' AND reaction_set_for('vent', true) = 'after_dark'
  AND reaction_set_for('story', true) = 'after_dark' AND reaction_set_for(NULL, NULL) = 'vent',
  'sets: NSFW wins, then thread/story, else vent');

-- ===========================================================================
-- 1. Fixture
-- ===========================================================================
\set A '''aaaaaaaa-0000-0000-0000-000000010001'''
\set B '''aaaaaaaa-0000-0000-0000-000000010002'''
\set C '''aaaaaaaa-0000-0000-0000-000000010003'''
\set V '''f1f1f1f1-0000-0000-0000-000000010001'''
\set V2 '''f1f1f1f1-0000-0000-0000-000000010002'''
\set T '''f1f1f1f1-0000-0000-0000-000000010003'''
\set N '''f1f1f1f1-0000-0000-0000-000000010004'''
\set CLOSED '''f1f1f1f1-0000-0000-0000-000000010005'''
\set DRAFT '''f1f1f1f1-0000-0000-0000-000000010006'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada10@test.local'), (:B, 'ben10@test.local'), (:C, 'cat10@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada10'), (:B, 'ben10'), (:C, 'cat10');
INSERT INTO public.profile_private (user_id, date_of_birth) VALUES
  (:A, '1990-01-01'), (:B, '1990-01-01'), (:C, '1990-01-01')
ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth;
UPDATE profile_private SET show_nsfw = true WHERE user_id = :C;

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:V, :A, '<p>vent</p>', now()), (:V2, :A, '<p>vent two</p>', now());
INSERT INTO fragments (id, user_id, content, post_type, series_slug, series_title, published_at)
  VALUES (:T, :A, '<p>thread</p>', 'thread', 'a-thread', 'A thread', now());
INSERT INTO fragments (id, user_id, content, is_nsfw, published_at)
  VALUES (:N, :A, '<p>hot</p>', true, now());
INSERT INTO fragments (id, user_id, content, reactions_open, published_at)
  VALUES (:CLOSED, :A, '<p>closed</p>', false, now());
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:DRAFT, :A, '<p>draft</p>', true);
RESET ROLE;

-- ===========================================================================
-- 2. Set, switch, remove
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);

SELECT FROM pg_temp.ok(set_fragment_reaction(:V, 'vent.heard') = 'vent.heard', 'set: a reaction from the post''s set');
SELECT FROM pg_temp.ok(set_fragment_reaction(:V, 'vent.same') = 'vent.same', 'switch: returns the new one');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions WHERE fragment_id = :V AND user_id = :B)
      = ARRAY['vent.same'],
  'switch: another reaction replaces it (one per user per post)');
SELECT FROM pg_temp.ok(set_fragment_reaction(:V, 'vent.same') = 'vent.same', 'set: the same one again');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :V AND user_id = :B) = 1,
  'set: the same one again changes nothing');
SELECT FROM pg_temp.ok(set_fragment_reaction(:V, NULL) IS NULL, 'remove: returns null');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :V AND user_id = :B),
  'remove: null removes it');
SELECT FROM pg_temp.ok(
  set_fragment_reaction(:T, 'story.gripping') = 'story.gripping',
  'set: threads use the Story set');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'story.loved_it')$q$, :V)) = '22023'
  AND pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.hug')$q$, :T)) = '22023'
  AND pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'like')$q$, :V)) = '22023',
  'set: reactions from another set, or unknown ones, are refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'after_dark.hot')$q$, :V, :B)) = '22023'
  AND pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'vent.nope')$q$, :V, :B)) IN ('22023', '23514')
  AND pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, type) VALUES (%L, %L, 'daa3148f-b839-4a06-8bb8-319bfe14a5cd')$q$, :V, :B)) IS NOT NULL,
  'direct writes: the same rules (and the old like type alone is refused)');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'vent.hug')$q$, :V, :B)) IS NULL
  AND pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'vent.same')$q$, :V, :B)) = '23505',
  'direct writes: one per user per post and set');
SELECT set_fragment_reaction(:V, NULL);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.hug')$q$, :CLOSED)) = '42501',
  'reactions off: new reactions refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.hug')$q$, :DRAFT)) = 'P0002'
  AND pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'after_dark.hot')$q$, :N)) = 'P0002',
  'drafts, and NSFW posts without the opt-in, are not found');
RESET ROLE;

-- Reactions turned off after someone reacted: removing still works.
SET ROLE service_role;
UPDATE fragments SET reactions_open = true WHERE id = :CLOSED;
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:CLOSED, :C, 'vent.hug');
UPDATE fragments SET reactions_open = false WHERE id = :CLOSED;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.same')$q$, :CLOSED)) = '42501',
  'reactions off: no switching');
SELECT set_fragment_reaction(:CLOSED, NULL);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :CLOSED),
  'reactions off: removing works');
RESET ROLE;

-- ===========================================================================
-- 3. Summaries, and a post whose set changes
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT set_fragment_reaction(:V2, 'vent.hug');
SELECT pg_temp.as_user(:C);
SELECT set_fragment_reaction(:V2, 'vent.hug');
SELECT pg_temp.as_user(:A);
SELECT set_fragment_reaction(:V2, 'vent.strength');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT reaction_set = 'vent'
          AND counts = '{"vent.hug": 2, "vent.strength": 1}'::jsonb
          AND viewer_reaction = 'vent.hug'
     FROM fragment_reaction_summaries(ARRAY[:V2]::uuid[])),
  'summaries: counts per reaction and the viewer''s own');
SELECT FROM pg_temp.ok(
  (SELECT reaction_set = 'story' AND counts = '{"story.gripping": 1}'::jsonb
          AND viewer_reaction = 'story.gripping'
     FROM fragment_reaction_summaries(ARRAY[:T]::uuid[]))
  AND (SELECT reaction_set = 'vent' AND counts = '{}'::jsonb AND viewer_reaction IS NULL
     FROM fragment_reaction_summaries(ARRAY[:CLOSED]::uuid[]))
  AND (SELECT count(*) FROM fragment_reaction_summaries(ARRAY[:V2, :N, :DRAFT]::uuid[])) = 1,
  'summaries: the set even with no reactions; only posts you can see');
RESET ROLE;

-- Flag it NSFW: old reactions stay, but the After dark set shows.
SET ROLE service_role;
UPDATE fragments SET is_nsfw = true WHERE id = :V2;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  (SELECT reaction_set = 'after_dark' AND counts = '{}'::jsonb AND viewer_reaction IS NULL
     FROM fragment_reaction_summaries(ARRAY[:V2]::uuid[]))
  AND (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :V2) = 3,
  'set change: old reactions kept, not shown or counted');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.same')$q$, :V2)) = '22023',
  'set change: the old set is refused');
SELECT set_fragment_reaction(:V2, 'after_dark.hot');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :V2 AND user_id = :C) = 2,
  'set change: the old reaction stays alongside the new one');
SELECT FROM pg_temp.ok(
  (SELECT counts = '{"after_dark.hot": 1}'::jsonb AND viewer_reaction = 'after_dark.hot'
     FROM fragment_reaction_summaries(ARRAY[:V2]::uuid[])),
  'set change: counts the new set');
SELECT set_fragment_reaction(:V2, NULL);
SELECT FROM pg_temp.ok(
  (SELECT reaction_key FROM fragment_reactions WHERE fragment_id = :V2 AND user_id = :C) = 'vent.hug',
  'set change: removing touches only the current set');
RESET ROLE;
SET ROLE service_role;
UPDATE fragments SET is_nsfw = false WHERE id = :V2;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  (SELECT reaction_set = 'vent' AND counts = '{"vent.hug": 2, "vent.strength": 1}'::jsonb
          AND viewer_reaction = 'vent.hug'
     FROM fragment_reaction_summaries(ARRAY[:V2]::uuid[])),
  'set change: unflagged, the old reactions show again');
RESET ROLE;

-- ===========================================================================
-- 4. Notifications and pushes
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT set_fragment_reaction(:V, 'vent.heard');
SELECT create_notification(:A, 'reaction', :V);
SELECT set_fragment_reaction(:V, 'vent.strength');
SELECT create_notification(:A, 'reaction', :V);
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM notifications
    WHERE user_id = :A AND actor_id = :B AND type = 'reaction' AND fragment_id = :V)
    = ARRAY['vent.strength'],
  'notifications: name the reaction; switching replaces the earlier one');
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT set_fragment_reaction(:V, NULL);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'reaction', %L)$q$, :A, :V)) = '42501',
  'notifications: no reaction, no notification');
SELECT pg_temp.as_user(:C);
SELECT create_notification(:A, 'reaction', :V2);
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT reaction_key FROM notifications WHERE user_id = :A AND actor_id = :C AND fragment_id = :V2) = 'vent.hug',
  'notifications: the reaction in the post''s current set');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO push_outbox (user_id, category, title, url) VALUES (%L, 'reaction', 'ben10 reacted Hug to your post', '/post/x')$q$, :A)) IS NULL,
  'pushes: the reaction category');
RESET ROLE;

-- ===========================================================================
-- 5. Discover counts the current set only
-- ===========================================================================
SELECT FROM pg_temp.ok(
  pg_get_functiondef('public.feed_discover(timestamp with time zone, numeric, uuid, integer)'::regprocedure)
    LIKE '%reaction_set_for(f.post_type, f.is_nsfw)%',
  'discover: counts current-set reactions');
