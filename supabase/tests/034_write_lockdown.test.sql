-- Tests for supabase/migrations/034_write_lockdown.sql (F.36). Run by
-- scripts/test-db.sh after 034 has been applied twice.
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
\set A '''aaaaaaaa-0000-0000-0000-000000037001'''
\set B '''aaaaaaaa-0000-0000-0000-000000037002'''
\set C '''aaaaaaaa-0000-0000-0000-000000037003'''
\set DUE '''f3f3f3f3-0000-0000-0000-000000037004'''
\set LATE '''f3f3f3f3-0000-0000-0000-000000038001'''
\set K '''d3d3d3d3-0000-0000-0000-000000037001'''

-- The sweep: every table and view, every way of writing.
SELECT FROM pg_temp.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_class c, unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
       AND has_table_privilege(r, c.oid, p))
  AND NOT EXISTS (
    SELECT 1 FROM pg_class c, unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['INSERT', 'UPDATE']) p
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v')
       AND has_any_column_privilege(r, c.oid, p)),
  'no table, view or column can be written by a signed-in or signed-out client');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND cmd <> 'SELECT'),
  'no policy allows writing');
BEGIN;
CREATE TABLE public.tmp_f36 (id int);
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.tmp_f36', 'INSERT') AND NOT has_table_privilege('anon', 'public.tmp_f36', 'DELETE'),
  'a new table starts closed');
ROLLBACK;

-- As a signed-in person, with the rows the old policies allowed.
SELECT pg_temp.as_user(:C);
SET ROLE authenticated;
SELECT FROM pg_temp.ok(
  (SELECT bool_and(pg_temp.fails(q) = '42501') FROM unnest(ARRAY[
    format('INSERT INTO follows (follower_id, following_id) VALUES (%L, %L)', :C, :B),
    format('DELETE FROM follows WHERE follower_id = %L', :C),
    format('INSERT INTO saved_fragments (user_id, fragment_id) VALUES (%L, %L)', :C, :DUE),
    format('INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (gen_random_uuid(), %L, ''[]'')', :C),
    format('INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (%L, %L)', :C, :B),
    format('UPDATE profile_private SET settings = ''{}'' WHERE user_id = %L', :C),
    format('UPDATE profiles SET bio = ''x'' WHERE id = %L', :C),
    format('UPDATE notifications SET read = true WHERE user_id = %L', :C),
    format('UPDATE conversation_participants SET last_read_at = now() WHERE user_id = %L', :C),
    format('INSERT INTO community_members (community_id, user_id, role) VALUES (%L, %L, ''member'')', :K, :C),
    format('DELETE FROM fragments WHERE user_id = %L', :C),
    'INSERT INTO tags (tag, slug) VALUES (''x'', ''x'')']) q),
  'follows, saves, message reactions, blocks, settings, profiles, read marks, memberships, posts, tags: refused');
-- Reading still works.
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM follows WHERE follower_id = :C) AND EXISTS (SELECT 1 FROM profile_private WHERE user_id = :C)
  AND EXISTS (SELECT 1 FROM conversation_participants WHERE user_id = :C),
  'your own rows can still be read');
RESET ROLE;

-- Reads that went with a write policy.
INSERT INTO push_tokens (user_id, token, platform) VALUES (:C, 'tok38', 'web'), (:B, 'tok38b', 'web');
INSERT INTO community_members (community_id, user_id, role) VALUES (:K, :C, 'moderator');
INSERT INTO community_bans (community_id, user_id) VALUES (:K, :B);
SET ROLE authenticated;
SELECT FROM pg_temp.ok((SELECT array_agg(token) = ARRAY['tok38'] FROM push_tokens)
  AND (SELECT count(*) = 1 FROM community_bans WHERE community_id = :K), 'your push tokens, and bans for a community''s moderators');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM community_bans WHERE community_id = :K), 'bans: not for its members');
RESET ROLE;

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:LATE, :A, '<p>x</p>', now() + interval '1 day');
SELECT FROM pg_temp.ok((SELECT NOT is_draft AND published_at <= clock_timestamp() AND scheduled_for IS NULL FROM fragments WHERE id = :LATE),
  'a post that''s up is never dated ahead');
RESET ROLE;
