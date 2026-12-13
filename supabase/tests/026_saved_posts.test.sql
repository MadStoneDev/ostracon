-- Tests for supabase/migrations/026_saved_posts.sql. Run by
-- scripts/test-db.sh after 026 has been applied twice.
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

CREATE FUNCTION pg_temp.fails(sql text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;

-- A writes the posts. B is a stranger. C follows A.
\set A '''aaaaaaaa-0000-0000-0000-000000026001'''
\set B '''aaaaaaaa-0000-0000-0000-000000026002'''
\set C '''aaaaaaaa-0000-0000-0000-000000026003'''
\set P1 '''f6f6f6f6-0000-0000-0000-000000026001'''
\set P2 '''f6f6f6f6-0000-0000-0000-000000026002'''
\set P3 '''f6f6f6f6-0000-0000-0000-000000026003'''

-- ---------------------------------------------------------------------------
-- Schema and grants
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('anon', 'public.saved_fragments', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.saved_fragments', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.saved_fragments', 'UPDATE')
  AND has_table_privilege('authenticated', 'public.saved_fragments', 'INSERT')
  AND has_table_privilege('authenticated', 'public.saved_fragments', 'DELETE')
  AND has_table_privilege('authenticated', 'public.saved_fragments', 'SELECT'),
  'grants: signed-in people add, read and remove their saves; nobody edits them');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_policies WHERE tablename = 'saved_fragments' AND cmd = 'INSERT') = 1,
  'schema: one insert policy (running the migration twice adds nothing)');

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada26@test.local'), (:B, 'ben26@test.local'), (:C, 'cat26@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada26'), (:B, 'ben26'), (:C, 'cat26');
INSERT INTO public.follows (follower_id, following_id) VALUES (:C, :A);

SET ROLE service_role;
-- P1 public, P2 followers only, P3 a draft.
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P1, :A, '<p>one</p>', now() - interval '1 hour');
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES (:P2, :A, '<p>two</p>', now() - interval '1 hour', 'followers');
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:P3, :A, '<p>three</p>', true);
RESET ROLE;

SET ROLE authenticated;

-- ---------------------------------------------------------------------------
-- Saving what you can see
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user(:B);
INSERT INTO saved_fragments (user_id, fragment_id) VALUES (:B, :P1);
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments WHERE user_id = :B) = 1, 'save: a public post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO saved_fragments (user_id, fragment_id) VALUES (%L, %L)', :B, :P2)),
  'save: not a followers-only post of someone you don''t follow');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO saved_fragments (user_id, fragment_id) VALUES (%L, %L)', :B, :P3)),
  'save: not someone else''s draft');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO saved_fragments (user_id, fragment_id) VALUES (%L, %L)', :C, :P1)),
  'save: only for yourself');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE saved_fragments SET created_at = now() WHERE user_id = %L', :B)),
  'save: rows can''t be edited');

SELECT pg_temp.as_user(:C);
INSERT INTO saved_fragments (user_id, fragment_id) VALUES (:C, :P2);
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments WHERE user_id = :C) = 1, 'save: followers-only, as a follower');

SELECT pg_temp.as_user(:A);
INSERT INTO saved_fragments (user_id, fragment_id) VALUES (:A, :P3);
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments WHERE user_id = :A) = 1, 'save: your own draft');
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments) = 1, 'read: only your own saves');

-- ---------------------------------------------------------------------------
-- A post you can no longer see can still be unsaved
-- ---------------------------------------------------------------------------
RESET ROLE;
DELETE FROM follows WHERE follower_id = :C AND following_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments WHERE user_id = :C) = 1, 'unfollowed: the save stays');
SELECT FROM pg_temp.ok((SELECT count(*) FROM fragments WHERE id = :P2) = 0, 'unfollowed: the post is hidden');
DELETE FROM saved_fragments WHERE user_id = :C AND fragment_id = :P2;
SELECT FROM pg_temp.ok((SELECT count(*) FROM saved_fragments WHERE user_id = :C) = 0, 'unsave: works for a post you can''t see');

RESET ROLE;
