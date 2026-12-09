-- Tests for supabase/migrations/020_profile_tabs.sql. Run by
-- scripts/test-db.sh after 020 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000020001'''
\set B '''aaaaaaaa-0000-0000-0000-000000020002'''
\set C '''aaaaaaaa-0000-0000-0000-000000020003'''
\set P1 '''f9f9f9f9-0000-0000-0000-000000020001'''
\set P2 '''f9f9f9f9-0000-0000-0000-000000020002'''
\set P3 '''f9f9f9f9-0000-0000-0000-000000020003'''
\set GONE '''f9f9f9f9-0000-0000-0000-000000020004'''
\set FOLLOWERS '''f9f9f9f9-0000-0000-0000-000000020005'''
\set DRAFT '''f9f9f9f9-0000-0000-0000-000000020006'''
\set PRE_A '''aaaaaaaa-0000-0000-0000-000000020aa1'''

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT NOT convalidated FROM pg_constraint
    WHERE conname = 'profiles_bio_length' AND conrelid = 'public.profiles'::regclass),
  'schema: the bio limit is there, NOT VALID');
SELECT FROM pg_temp.ok(
  to_regclass('public.idx_fragments_user_drafts') IS NOT NULL,
  'schema: drafts index');
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('anon', 'public.my_reacted_posts(timestamp with time zone, uuid, integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.my_reacted_posts(timestamp with time zone, uuid, integer)', 'EXECUTE'),
  'schema: only signed-in callers list their reactions');
SELECT FROM pg_temp.ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.my_reacted_posts(timestamp with time zone, uuid, integer)'::regprocedure),
  'schema: my_reacted_posts runs as the caller (row-level security applies)');

-- ---------------------------------------------------------------------------
-- 1. Bio length
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT char_length(bio) FROM profiles WHERE id = :PRE_A) = 600,
  'bio: a longer bio already there is left alone');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET bio = repeat('y', 501) WHERE id = %L$q$, :PRE_A)) = '23514',
  'bio: a new bio over 500 characters is refused');
UPDATE profiles SET bio = repeat('é', 500) WHERE id = :PRE_A;
SELECT FROM pg_temp.ok(
  (SELECT char_length(bio) FROM profiles WHERE id = :PRE_A) = 500,
  'bio: 500 characters (not bytes) fit');
UPDATE profiles SET bio = NULL WHERE id = :PRE_A;

-- ---------------------------------------------------------------------------
-- 2. Drafts: only the author sees them
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada20@test.local'), (:B, 'ben20@test.local'), (:C, 'cat20@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada20'), (:B, 'ben20'), (:C, 'cat20');
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:DRAFT, :A, '<p>draft</p>', true);

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :DRAFT),
  'drafts: the author sees their draft');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE id = :DRAFT),
  'drafts: nobody else does');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3. Reacted: newest reaction first, the caller's own, visible posts only
-- ---------------------------------------------------------------------------
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:P1, :B, '<p>one</p>', now() - interval '3 days'),
  (:P2, :B, '<p>two</p>', now() - interval '2 days'),
  (:P3, :C, '<p>three</p>', now() - interval '1 day'),
  (:GONE, :B, '<p>gone</p>', now() - interval '1 day');
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES
  (:FOLLOWERS, :C, '<p>followers</p>', now() - interval '1 day', 'followers');
INSERT INTO follows (follower_id, following_id) VALUES (:A, :C);

-- A reacted to P3 long ago, then P1, then P2, the followers-only post and
-- the soon-deleted one; C reacted to P1 most recently of all.
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  (:P3, :A, 'vent.hug', now() - interval '5 hours'),
  (:P1, :A, 'vent.hug', now() - interval '4 hours'),
  (:P2, :A, 'vent.heard', now() - interval '3 hours'),
  (:FOLLOWERS, :A, 'vent.hug', now() - interval '2 hours'),
  (:GONE, :A, 'vent.hug', now() - interval '1 hour'),
  (:P1, :C, 'vent.same', now());
UPDATE fragments SET deleted_at = now() WHERE id = :GONE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id::text ORDER BY reacted_at DESC) FROM my_reacted_posts())
    = ARRAY[:FOLLOWERS, :P2, :P1, :P3],
  'reacted: newest reaction first, deleted posts left out');
SELECT FROM pg_temp.ok(
  (SELECT reaction_key FROM my_reacted_posts() WHERE fragment_id = :P2) = 'vent.heard',
  'reacted: rows carry the reaction');

-- Changing a reaction counts as reacting again.
SELECT set_fragment_reaction(:P3, 'vent.same');
SELECT FROM pg_temp.ok(
  (SELECT fragment_id::text FROM my_reacted_posts(NULL, NULL, 1)) = :P3,
  'reacted: a changed reaction moves to the top');

-- Paging on (reacted_at, fragment_id).
SELECT reacted_at AS c_at, fragment_id AS c_id FROM my_reacted_posts(NULL, NULL, 2) ORDER BY reacted_at LIMIT 1 \gset
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id::text ORDER BY reacted_at DESC) FROM my_reacted_posts(:'c_at', :'c_id', 10))
    = ARRAY[:P2, :P1],
  'reacted: the next page continues after the cursor');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM my_reacted_posts(NULL, NULL, 1000)) = 4
  AND (SELECT count(*) FROM my_reacted_posts(NULL, NULL, 0)) = 1,
  'reacted: the limit is kept between 1 and 50');

-- A post A can no longer see drops out.
RESET ROLE;
DELETE FROM follows WHERE follower_id = :A AND following_id = :C;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM my_reacted_posts() WHERE fragment_id = :FOLLOWERS),
  'reacted: posts the caller can no longer see are left out');

-- Only your own: C sees C's reaction, not A's.
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id::text) FROM my_reacted_posts()) = ARRAY[:P1],
  'reacted: only the caller''s own reactions');

-- Signed out: nothing.
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '{}', false);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM my_reacted_posts()),
  'reacted: no caller, no rows');
RESET ROLE;

\echo '020_profile_tabs: all passed'
