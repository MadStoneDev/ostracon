-- Tests for supabase/migrations/011_profiles_communities.sql. Run by
-- scripts/test-db.sh after 011 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000011001'''
\set B '''aaaaaaaa-0000-0000-0000-000000011002'''
\set C '''aaaaaaaa-0000-0000-0000-000000011003'''
\set ANON '''00000000-0000-4000-a000-00000000a404'''
\set P '''f1f1f1f1-0000-0000-0000-000000011001'''
\set Q '''f1f1f1f1-0000-0000-0000-000000011002'''
\set AN '''f1f1f1f1-0000-0000-0000-000000011003'''
\set C1 '''c1c1c1c1-0000-0000-0000-000000011001'''
\set C2 '''c1c1c1c1-0000-0000-0000-000000011002'''
\set C3 '''c1c1c1c1-0000-0000-0000-000000011003'''
\set C4 '''c1c1c1c1-0000-0000-0000-000000011004'''
\set C5 '''c1c1c1c1-0000-0000-0000-000000011005'''
\set C6 '''c1c1c1c1-0000-0000-0000-000000011006'''
\set CM '''cccccccc-0000-0000-0000-000000011001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada11@test.local'), (:B, 'ben11@test.local'), (:C, 'cat11@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada11'), (:B, 'ben11'), (:C, 'cat11');
INSERT INTO public.profile_private (user_id, date_of_birth) VALUES
  (:A, '1990-01-01'), (:B, '1990-01-01'), (:C, '1990-01-01')
ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth;

-- ===========================================================================
-- 1. Display names
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET display_name = 'Ada' WHERE id = %L$q$, :A)) = '42501',
  'display name: users can''t set it directly');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET bio = 'hello' WHERE id = %L$q$, :A)) IS NULL,
  'display name: other profile edits still work');
RESET ROLE;

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET display_name = 'Ada Lovelace' WHERE id = %L$q$, :A)) IS NULL,
  'display name: the server sets it');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET display_name = %L WHERE id = %L$q$, repeat('x', 41), :A)) = '23514'
  AND pg_temp.fails(format($q$UPDATE profiles SET display_name = ' Ada' WHERE id = %L$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$UPDATE profiles SET display_name = '' WHERE id = %L$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$UPDATE profiles SET display_name = E'Ada\nL' WHERE id = %L$q$, :A)) = '23514',
  'display name: 1-40 characters, trimmed, one line');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profiles SET display_name = %L WHERE id = %L$q$, repeat('é', 40), :B)) IS NULL,
  'display name: 40 characters (not bytes) is fine');
UPDATE profiles SET display_name = NULL WHERE id = :B;
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT display_name FROM profiles WHERE id = :A) = 'Ada Lovelace',
  'display name: readable by anyone');
RESET ROLE;

-- ===========================================================================
-- 2. Comment replies: one level
-- ===========================================================================
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:P, :A, '<p>Post</p>', now()),
  (:Q, :A, '<p>Other post</p>', now());
INSERT INTO fragments (id, user_id, content, is_anonymous, published_at) VALUES
  (:AN, :A, '<p>Anonymous post</p>', true, now());
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:C1, :P, :B, 'top-level');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_comments (id, fragment_id, user_id, content, parent_id) VALUES (%L, %L, %L, 'reply', %L)$q$, :C2, :P, :C, :C1)) IS NULL,
  'replies: to a top-level comment on the same post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_comments (fragment_id, user_id, content, parent_id) VALUES (%L, %L, 'deeper', %L)$q$, :P, :B, :C2)) = '23514',
  'replies: one level only');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_comments (fragment_id, user_id, content, parent_id) VALUES (%L, %L, 'elsewhere', %L)$q$, :Q, :B, :C1)) = '23514',
  'replies: not across posts');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE fragment_comments SET parent_id = %L WHERE id = %L$q$, :C2, :C1)) = '23514',
  'replies: a comment can''t be moved under a reply');
RESET ROLE;

-- ===========================================================================
-- 3. 'reply' notifications
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  create_notification(:B, 'reply', :P, :C2) IS NOT NULL,
  'reply notification: to the comment''s author');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'reply', %L, %L)$q$, :A, :P, :C2)) = '42501',
  'reply notification: not to someone else');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'reply', %L, %L)$q$, :B, :P, :C1)) = '42501',
  'reply notification: only for a reply');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'reply', %L, %L)$q$, :B, :P, :C2)) = '42501',
  'reply notification: not from someone who didn''t write the reply');
RESET ROLE;

-- The anonymous post's author comments ("Anonymous · author"); C replies to
-- it, and the author replies to C anonymously.
SET ROLE service_role;
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:C3, :AN, :A, 'author comment'),
  (:C5, :AN, :C, 'C comment');
INSERT INTO fragment_comments (id, fragment_id, user_id, content, parent_id) VALUES
  (:C4, :AN, :C, 'reply to anonymous', :C3),
  (:C6, :AN, :A, 'anonymous reply', :C5);
SELECT FROM pg_temp.ok(
  (SELECT user_id FROM fragment_comments WHERE id = :C3) = :ANON
  AND (SELECT user_id FROM fragment_comments WHERE id = :C6) = :ANON,
  'replies: the anonymous author''s replies stay anonymous');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  create_notification(:ANON, 'reply', :AN, :C4) IS NOT NULL,
  'reply notification: to the real author of an anonymous comment');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  create_notification(:C, 'reply', :AN, :C6) IS NOT NULL,
  'reply notification: an anonymous reply notifies the comment''s author');
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE type = 'reply' AND comment_id = :C4 AND user_id = :A AND actor_id = :C) = 1,
  'reply notification: the anonymous comment''s author gets it, not the placeholder');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE type = 'reply' AND comment_id = :C6 AND user_id = :C) = :ANON,
  'reply notification: an anonymous reply comes from Anonymous');

-- ===========================================================================
-- 4. Word counts
-- ===========================================================================
SELECT FROM pg_temp.ok(
  html_word_count('<p>One two&nbsp;three</p><p>four</p>') = 4
  AND html_word_count('<p></p>') = 0
  AND html_word_count(NULL) = 0,
  'word count: tags and entities are spaces');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE fragments SET word_count = -1 WHERE id = %L$q$, :P)) = '23514'
  AND pg_temp.fails(format($q$UPDATE fragments SET word_count = 230 WHERE id = %L$q$, :P)) IS NULL,
  'word count: stored, never negative');
RESET ROLE;

-- ===========================================================================
-- 5. Community categories
-- ===========================================================================
SET ROLE service_role;
INSERT INTO communities (id, name, display_name, created_by) VALUES (:CM, 'nightshift11', 'Night Shift', :A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE communities SET category = 'venting' WHERE id = %L$q$, :CM)) IS NULL
  AND pg_temp.fails(format($q$UPDATE communities SET category = 'small_wins' WHERE id = %L$q$, :CM)) IS NULL
  AND pg_temp.fails(format($q$UPDATE communities SET category = 'memes' WHERE id = %L$q$, :CM)) = '23514',
  'categories: venting, stories or small_wins');
RESET ROLE;

-- ===========================================================================
-- 6. Community reports
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO community_reports (community_id, reporter_id, reason) VALUES (%L, %L, 'spam')$q$, :CM, :B)) = '42501',
  'community reports: users can''t write them directly');
RESET ROLE;

SET ROLE service_role;
INSERT INTO community_reports (community_id, reporter_id, reason) VALUES (:CM, :B, 'Spam');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO community_reports (community_id, reporter_id, reason) VALUES (%L, %L, 'Again')$q$, :CM, :B)) = '23505',
  'community reports: one open report per person');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM community_reports) = 0,
  'community reports: hidden from users (even their own)');
RESET ROLE;

\echo 'All 011_profiles_communities tests passed.'
