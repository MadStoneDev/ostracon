-- Tests for supabase/migrations/007_posting.sql. Run by scripts/test-db.sh
-- after 007 has been applied twice (and 007_posting.pre.sql before it).
-- Users: ada (A), ben (B), cy (C, site moderator), dee (D, deletes account).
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

-- Runs sql; returns the SQLSTATE it failed with, or NULL if it went through.
CREATE FUNCTION pg_temp.fails(sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

\set ANON '''00000000-0000-4000-a000-00000000a404'''
\set A '''aaaaaaaa-0000-0000-0000-0000000007f1'''
\set B '''aaaaaaaa-0000-0000-0000-0000000007f2'''
\set C '''aaaaaaaa-0000-0000-0000-0000000007f3'''
\set D '''aaaaaaaa-0000-0000-0000-0000000007f4'''
\set P1 '''f7f7f7f7-0000-0000-0000-000000000001'''
\set P2 '''f7f7f7f7-0000-0000-0000-000000000002'''
\set P3 '''f7f7f7f7-0000-0000-0000-000000000003'''
\set P4 '''f7f7f7f7-0000-0000-0000-000000000004'''
\set P5 '''f7f7f7f7-0000-0000-0000-000000000005'''


INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada7@test.local'), (:B, 'ben7@test.local'),
  (:C, 'cy7@test.local'), (:D, 'dee7@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada7'), (:B, 'ben7'), (:C, 'cy7'), (:D, 'dee7');
UPDATE public.profiles SET is_moderator = true WHERE id = :C;

-- ===========================================================================
-- 0. Carry-over of the old NSFW setting (fixture in 007_posting.pre.sql)
-- ===========================================================================
SELECT FROM pg_temp.ok(
  (SELECT show_nsfw FROM profile_private WHERE user_id = 'aaaaaaaa-0000-0000-0000-0000000007a1')
  AND NOT (SELECT show_nsfw FROM profile_private WHERE user_id = 'aaaaaaaa-0000-0000-0000-0000000007a2')
  AND NOT (SELECT show_nsfw FROM profile_private WHERE user_id = 'aaaaaaaa-0000-0000-0000-0000000007a3'),
  'carry-over: opted-in adults keep NSFW on; others (and no date of birth) off');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM profile_private WHERE settings ? 'allow_sensitive_content')
  AND (SELECT settings ->> 'blur_sensitive_content' = 'false' FROM profile_private
        WHERE user_id = 'aaaaaaaa-0000-0000-0000-0000000007a1'),
  'carry-over: old key removed, other settings kept');

-- ===========================================================================
-- 1. Placeholder account
-- ===========================================================================
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM profiles WHERE id = :ANON AND lower(username) LIKE 'anonymous%')
  AND (SELECT count(*) = 1 FROM auth.users WHERE id = :ANON AND email IS NULL
         AND encrypted_password IS NULL),
  'placeholder: Anonymous profile exists, with no way to sign in');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO follows (follower_id, following_id) VALUES (%L, %L)$q$, :B, :ANON)) = '23514',
  'placeholder: nobody can follow it');

-- ===========================================================================
-- 2. Anonymous posts
-- ===========================================================================
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_anonymous, published_at)
  VALUES (:P1, :A, '<p>anon</p>', true, now());
-- An anonymous draft keeps its author until it's published.
INSERT INTO fragments (id, user_id, content, is_anonymous, is_draft)
  VALUES (:P2, :A, '<p>anon draft</p>', true, true);
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragments WHERE id = :P1)
  AND (SELECT user_id = :A FROM fragment_authors WHERE fragment_id = :P1),
  'anonymous: published post belongs to the placeholder; author kept in fragment_authors');
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A FROM fragments WHERE id = :P2)
  AND NOT EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = :P2),
  'anonymous: a draft keeps its real author');

-- Others see "Anonymous" and can't find the author.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragments WHERE id = :P1),
  'anonymous: others read the post as the placeholder''s');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM fragment_authors),
  'anonymous: others can''t read fragment_authors');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM fragments WHERE user_id = :A AND id = :P1),
  'anonymous: not listed under the author');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_authors (fragment_id, user_id) VALUES (%L, %L)$q$, :P1, :B)) = '42501',
  'anonymous: users can''t claim a post');
-- Like it, then try create_notification as an oracle: naming the real author
-- fails exactly like naming anyone else.
INSERT INTO fragment_reactions (fragment_id, user_id, type) VALUES (:P1, :B, 'daa3148f-b839-4a06-8bb8-319bfe14a5cd');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'reaction', %L)$q$, :A, :P1)) = '42501'
  AND pg_temp.fails(format($q$SELECT create_notification(%L, 'reaction', %L)$q$, :C, :P1)) = '42501',
  'notifications: can''t be used to test who wrote an anonymous post');
SELECT create_notification(:ANON, 'reaction', :P1) AS nid \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A AND actor_id = :B FROM notifications WHERE id = :'nid'),
  'notifications: a like on an anonymous post reaches its real author');
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT apply_fragment_anonymity()') IS NOT NULL,
  'trigger function is not callable directly');

-- The author sees and manages it as theirs.
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM fragment_authors WHERE fragment_id = :P1),
  'anonymous: the author sees it''s theirs');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM fragments WHERE id = :P2),
  'anonymous: the author sees their anonymous draft');
SELECT FROM pg_temp.ok(create_notification(:ANON, 'reaction', :P1) IS NULL,
  'notifications: liking your own anonymous post notifies nobody');
-- Mentioning someone from an anonymous post: it comes from "Anonymous".
SELECT create_notification(:B, 'mention', :P1) AS mid \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT actor_id = :ANON AND user_id = :B FROM notifications WHERE id = :'mid'),
  'notifications: a mention from an anonymous post comes from Anonymous');

-- Rules: public or ghost only, no stories, content warnings 1-60.
SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, is_anonymous, visibility) VALUES (%L, 'x', true, 'followers')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, is_anonymous, series_slug, series_title) VALUES (%L, 'x', true, 's', 'S')$q$, :A)) = '23514',
  'anonymous: not for followers/mutuals or stories');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, content_warning) VALUES (%L, 'x', %L)$q$, :A, repeat('x', 61))) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, content_warning) VALUES (%L, 'x', ' padded ')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, content_warning) VALUES (%L, 'x', '')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (id, user_id, content, content_warning) VALUES (%L, %L, 'x', %L)$q$, :P5, :A, repeat('x', 60))) IS NULL,
  'content warning: 1-60 characters, trimmed');

-- Publish the draft: it goes anonymous. Turn P1's anonymity off: back to A.
UPDATE fragments SET is_draft = false, published_at = now() WHERE id = :P2;
UPDATE fragments SET is_anonymous = false WHERE id = :P1;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragments WHERE id = :P2)
  AND (SELECT user_id = :A FROM fragment_authors WHERE fragment_id = :P2),
  'anonymous: publishing an anonymous draft hides the author');
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A FROM fragments WHERE id = :P1)
  AND NOT EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = :P1),
  'anonymous: turning it off gives the post back to its author');
SET ROLE service_role;
UPDATE fragments SET is_draft = true WHERE id = :P2;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A FROM fragments WHERE id = :P2)
  AND NOT EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = :P2),
  'anonymous: back to a draft, back to its author');
SET ROLE service_role;
UPDATE fragments SET is_draft = false WHERE id = :P2;
RESET ROLE;

-- The author can delete their anonymous post directly (others can't).
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
DELETE FROM fragments WHERE id = :P2;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragments WHERE id = :P2),
  'anonymous: others can''t delete it');
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
DELETE FROM fragments WHERE id = :P2;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM fragments WHERE id = :P2)
  AND (SELECT count(*) = 0 FROM fragment_authors WHERE fragment_id = :P2),
  'anonymous: the author can delete it');

-- Deleting an account deletes its anonymous posts.
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_anonymous) VALUES (:P3, :D, '<p>dee anon</p>', true);
RESET ROLE;
DELETE FROM auth.users WHERE id = :D;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM fragments WHERE id = :P3),
  'anonymous: deleting the account deletes its anonymous posts');

-- ===========================================================================
-- 3. NSFW opt-in
-- ===========================================================================
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_nsfw) VALUES (:P4, :A, '<p>nsfw</p>', true);
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
INSERT INTO profile_private (user_id, date_of_birth, settings) VALUES (:B, '1990-01-01', '{}');
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM fragments WHERE id = :P4),
  'nsfw: hidden from someone who hasn''t opted in');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET show_nsfw = true WHERE user_id = %L$q$, :B)) = '42501',
  'nsfw: users can''t switch it on directly');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET settings = '{"blur_sensitive_content": true}' WHERE user_id = %L$q$, :B)) IS NULL,
  'nsfw: other settings still save');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO profile_private (user_id, show_nsfw) VALUES (%L, true)$q$, :C)) = '42501',
  'nsfw: can''t insert a row with it on');
RESET ROLE;

SET ROLE service_role;
UPDATE profile_private SET show_nsfw = true, show_nsfw_changed_at = now() WHERE user_id = :B;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragments WHERE id = :P4),
  'nsfw: visible after opting in (through the server)');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragments WHERE id = :P4),
  'nsfw: the author always sees their own');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragments WHERE id = :P4),
  'nsfw: staff see it to moderate');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claims', '{"role": "anon"}', false);
SET ROLE anon;
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM fragments WHERE id = :P4),
  'nsfw: hidden when signed out');
RESET ROLE;

-- ===========================================================================
-- 4. Warnings: rule and note
-- ===========================================================================
SET ROLE service_role;
INSERT INTO user_warnings (user_id, reason, rule, rule_source, note)
  VALUES (:A, 'Harassment or bullying', 'Harassment or bullying', 'site', 'Please keep it civil.');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO user_warnings (user_id, reason, rule_source) VALUES (%L, 'x', 'elsewhere')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO user_warnings (user_id, reason, note) VALUES (%L, 'x', '')$q$, :A)) = '23514',
  'warnings: rule source and note are checked');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT rule = 'Harassment or bullying' AND note = 'Please keep it civil.' FROM user_warnings LIMIT 1),
  'warnings: the warned user reads the rule and the note');
RESET ROLE;

SELECT FROM pg_temp.ok(true, '007 tests complete');
