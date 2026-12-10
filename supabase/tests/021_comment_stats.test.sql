-- Tests for supabase/migrations/021_comment_stats.sql. Run by
-- scripts/test-db.sh after 021 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000021001'''
\set B '''aaaaaaaa-0000-0000-0000-000000021002'''
\set C '''aaaaaaaa-0000-0000-0000-000000021003'''
\set P1 '''f2f2f2f2-0000-0000-0000-000000021001'''
\set P2 '''f2f2f2f2-0000-0000-0000-000000021002'''
\set P3 '''f2f2f2f2-0000-0000-0000-000000021003'''
\set K1 '''c2c2c2c2-0000-0000-0000-000000021001'''
\set K2 '''c2c2c2c2-0000-0000-0000-000000021002'''
\set K3 '''c2c2c2c2-0000-0000-0000-000000021003'''
\set K4 '''c2c2c2c2-0000-0000-0000-000000021004'''
\set K5 '''c2c2c2c2-0000-0000-0000-000000021005'''

-- Schema
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('anon', 'public.fragment_comment_stats(uuid[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.fragment_comment_stats(uuid[])', 'EXECUTE'),
  'schema: only signed-in callers count comments');
SELECT FROM pg_temp.ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.fragment_comment_stats(uuid[])'::regprocedure),
  'schema: fragment_comment_stats runs as the caller (row-level security applies)');

-- A posts P1 (anonymous) and P2; C posts P3 for followers only.
INSERT INTO auth.users (id, email) VALUES (:A, 'ada21@test.local'), (:B, 'ben21@test.local'), (:C, 'cat21@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada21'), (:B, 'ben21'), (:C, 'cat21');

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_anonymous, published_at) VALUES (:P1, :A, '<p>anon</p>', true, now());
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P2, :A, '<p>two</p>', now());
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES (:P3, :C, '<p>three</p>', now(), 'followers');
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:K1, :P1, :A, 'author on own anonymous post'),
  (:K2, :P1, :B, 'ben on it'),
  (:K3, :P2, :B, 'ben on two'),
  (:K4, :P2, :B, 'deleted later'),
  (:K5, :P3, :C, 'cat on three');
UPDATE fragment_comments SET deleted_at = now() WHERE id = :K4;
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT comment_count FROM fragment_comment_stats(ARRAY[:P1, :P2]::uuid[]) WHERE fragment_id = :P1) = 2,
  'counts: every comment on the post');
SELECT FROM pg_temp.ok(
  (SELECT comment_count FROM fragment_comment_stats(ARRAY[:P1, :P2]::uuid[]) WHERE fragment_id = :P2) = 1,
  'counts: deleted comments don''t count');
SELECT FROM pg_temp.ok(
  (SELECT viewer_commented FROM fragment_comment_stats(ARRAY[:P1]::uuid[])),
  'commented: the author''s anonymous comment counts as theirs');
SELECT FROM pg_temp.ok(
  NOT (SELECT viewer_commented FROM fragment_comment_stats(ARRAY[:P2]::uuid[])),
  'commented: false when the caller hasn''t commented');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_comment_stats(ARRAY[:P3]::uuid[])),
  'visibility: comments on a post the caller can''t see aren''t counted');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_comment_stats(ARRAY[]::uuid[])) = 0,
  'no ids, no rows');

SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT viewer_commented FROM fragment_comment_stats(ARRAY[:P2]::uuid[])),
  'commented: as themselves');
RESET ROLE;

-- An index-backed plan (no sequential scan of every comment).
SET enable_seqscan = off;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_comment_stats(ARRAY[:P1, :P2]::uuid[])) = 2,
  'plan: runs with sequential scans off');
RESET enable_seqscan;
