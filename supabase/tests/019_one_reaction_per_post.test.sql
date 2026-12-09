-- Tests for supabase/migrations/019_one_reaction_per_post.sql. Run by
-- scripts/test-db.sh after 019 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000019001'''
\set B '''aaaaaaaa-0000-0000-0000-000000019002'''
\set C '''aaaaaaaa-0000-0000-0000-000000019003'''
\set D '''aaaaaaaa-0000-0000-0000-000000019004'''
\set E '''aaaaaaaa-0000-0000-0000-000000019005'''
\set F '''aaaaaaaa-0000-0000-0000-000000019006'''
\set POST '''f9f9f9f9-0000-0000-0000-000000019001'''
\set DRAFT '''f9f9f9f9-0000-0000-0000-000000019002'''
\set PRE_POST '''f9f9f9f9-0000-0000-0000-000000019aa1'''
\set PRE_B '''aaaaaaaa-0000-0000-0000-000000019aa2'''
\set PRE_C '''aaaaaaaa-0000-0000-0000-000000019aa3'''

-- ---------------------------------------------------------------------------
-- Existing data (fixture from 019_one_reaction_per_post.pre.sql)
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions
    WHERE fragment_id = :PRE_POST AND user_id = :PRE_B) = ARRAY['after_dark.hot'],
  'existing: the most recent reaction is kept (newer, current set)');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions
    WHERE fragment_id = :PRE_POST AND user_id = :PRE_C) = ARRAY['vent.same'],
  'existing: the most recent reaction is kept (newer, old set)');

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT indisunique FROM pg_index WHERE indexrelid = 'public.fragment_reactions_one_per_post'::regclass)
  AND to_regclass('public.fragment_reactions_one_per_set') IS NULL,
  'schema: unique per post and user replaces unique per set');
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('anon', 'public.fragment_people(uuid, text, timestamp with time zone, uuid, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.fragment_people_counts(uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.fragment_people(uuid, text, timestamp with time zone, uuid, integer)', 'EXECUTE'),
  'schema: only signed-in callers list people');

-- ---------------------------------------------------------------------------
-- One reaction per person per post
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada19@test.local'), (:B, 'ben19@test.local'), (:C, 'cat19@test.local'),
  (:D, 'dan19@test.local'), (:E, 'eve19@test.local'), (:F, 'fay19@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada19'), (:B, 'ben19'), (:C, 'cat19'), (:D, 'dan19'), (:E, 'eve19'), (:F, 'fay19');
UPDATE public.profiles SET display_name = 'Dan' WHERE id = :D;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:POST, :A, '<p>post</p>', now());
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:DRAFT, :A, '<p>draft</p>', true);

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT set_fragment_reaction(:POST, 'vent.heard');
SELECT set_fragment_reaction(:POST, 'vent.hug');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B) = ARRAY['vent.hug'],
  'one: picking another reaction replaces the old one');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'vent.same')$q$,
    :POST, :B)) = '23505',
  'one: a second row for the same person and post is refused');
SELECT (set_fragment_reaction(:POST, NULL) IS NULL) AS removed \gset
SELECT FROM pg_temp.ok(
  :'removed'::boolean
  AND NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B),
  'one: null removes it');
RESET ROLE;

-- The post's set changes (NSFW flag cleared): a reaction in the new set
-- replaces one held from the old set.
UPDATE fragments SET is_nsfw = false WHERE id = :PRE_POST;
SET ROLE authenticated;
SELECT pg_temp.as_user(:PRE_B);
SELECT set_fragment_reaction(:PRE_POST, 'vent.strength');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions WHERE fragment_id = :PRE_POST AND user_id = :PRE_B) = ARRAY['vent.strength'],
  'one: a reaction in the new set replaces one from the old set');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'after_dark.hot')$q$, :PRE_POST)) = '22023',
  'one: a reaction outside the current set is still refused');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- fragment_people / fragment_people_counts
-- ---------------------------------------------------------------------------
-- C and D comment; D, E and F hug; B blocks E and mutes F.
INSERT INTO fragment_comments (fragment_id, user_id, content, created_at) VALUES
  (:POST, :C, 'one', now() - interval '3 hours'),
  (:POST, :D, 'two', now() - interval '2 hours'),
  (:POST, :C, 'three', now() - interval '1 hour');
INSERT INTO fragment_comments (fragment_id, user_id, content, deleted_at) VALUES
  (:POST, :E, 'gone', now());
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  (:POST, :D, 'vent.hug', now() - interval '3 minutes'),
  (:POST, :E, 'vent.hug', now() - interval '2 minutes'),
  (:POST, :F, 'vent.hug', now() - interval '1 minute'),
  (:POST, :C, 'vent.same', now());
INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (:B, :E);
INSERT INTO muted_users (muter_id, muted_id) VALUES (:B, :F);

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username ORDER BY at DESC) FROM fragment_people(:POST, 'vent.hug')) = ARRAY['dan19'],
  'people: blocked and muted accounts are left out');
SELECT FROM pg_temp.ok(
  (SELECT display_name FROM fragment_people(:POST, 'vent.hug')) = 'Dan',
  'people: rows carry the display name');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username) FROM fragment_people(:POST, 'comments')) = ARRAY['cat19', 'dan19'],
  'people: commenters once each, by latest comment, deleted comments left out');
SELECT FROM pg_temp.ok(
  fragment_people_counts(:POST)
    = '{"comments": 2, "vent.heard": 0, "vent.hug": 1, "vent.same": 1, "vent.strength": 0}'::jsonb,
  'counts: every tab of the post''s set, counted the same way');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_people(:POST, 'story.gripping'))
  AND NOT EXISTS (SELECT 1 FROM fragment_people(:POST, 'nonsense')),
  'people: a tab outside the post''s set is empty');
SELECT FROM pg_temp.ok(
  fragment_people_counts(:DRAFT) IS NULL
  AND NOT EXISTS (SELECT 1 FROM fragment_people(:DRAFT, 'comments')),
  'people: nothing for a post the caller can''t see');

-- Paging
SELECT at AS p1_at, user_id AS p1_user FROM fragment_people(:POST, 'comments', NULL, NULL, 1) \gset
SELECT FROM pg_temp.ok(:'p1_user' = :C, 'paging: first page is the newest');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(user_id::text) FROM fragment_people(:POST, 'comments', :'p1_at', :'p1_user', 1)) = ARRAY[:D],
  'paging: the next page continues after the cursor');

-- Someone else sees the people B hid.
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_people(:POST, 'vent.hug')) = 3,
  'people: blocks and mutes are the caller''s own');
RESET ROLE;

\echo '019_one_reaction_per_post: all passed'
