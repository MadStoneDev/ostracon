-- Tests for supabase/migrations/023_first_run_muted_words.sql. Run by
-- scripts/test-db.sh after 023 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000023001'''
\set B '''aaaaaaaa-0000-0000-0000-000000023002'''
\set C '''aaaaaaaa-0000-0000-0000-000000023003'''
\set D '''aaaaaaaa-0000-0000-0000-000000023004'''
\set E '''aaaaaaaa-0000-0000-0000-000000023005'''
\set P1 '''f3f3f3f3-0000-0000-0000-000000023001'''
\set P2 '''f3f3f3f3-0000-0000-0000-000000023002'''
\set P3 '''f3f3f3f3-0000-0000-0000-000000023003'''
\set P4 '''f3f3f3f3-0000-0000-0000-000000023004'''
\set P5 '''f3f3f3f3-0000-0000-0000-000000023005'''
\set P6 '''f3f3f3f3-0000-0000-0000-000000023006'''
\set K1 '''c3c3c3c3-0000-0000-0000-000000023001'''
\set K2 '''c3c3c3c3-0000-0000-0000-000000023002'''
\set K3 '''c3c3c3c3-0000-0000-0000-000000023003'''
\set K4 '''c3c3c3c3-0000-0000-0000-000000023004'''
\set M1 '''d3d3d3d3-0000-0000-0000-000000023001'''
\set M2 '''d3d3d3d3-0000-0000-0000-000000023002'''

-- ---------------------------------------------------------------------------
-- Schema and grants
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profile_private' AND column_name = 'welcomed_at')
  AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'muted_words'),
  'schema: welcomed_at and muted_words');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('anon', 'public.muted_words', 'SELECT')
  AND has_table_privilege('authenticated', 'public.muted_words', 'SELECT')
  AND has_table_privilege('authenticated', 'public.muted_words', 'INSERT')
  AND has_table_privilege('authenticated', 'public.muted_words', 'DELETE')
  AND NOT has_table_privilege('authenticated', 'public.muted_words', 'UPDATE'),
  'grants: muted words are read, added and removed by their owner');
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('authenticated', 'public.muted_word_hit_for(uuid, uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.muted_word_hit_for(uuid, uuid, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.fragments_with_muted_words(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.welcome_people(integer)', 'EXECUTE'),
  'grants: checking someone else''s words is server only');
SELECT FROM pg_temp.ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.fragments_with_muted_words(uuid[])'::regprocedure)
  AND (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.welcome_people(integer)'::regprocedure)
  AND (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.welcome_communities(integer)'::regprocedure),
  'schema: reader functions run as the caller');

-- Normalising and matching
SELECT FROM pg_temp.ok(public.muted_text_normalize('  Spoilers:   SEVERANCE! ') = 'spoilers severance', 'normalize: case, punctuation and spaces');
SELECT FROM pg_temp.ok(public.muted_text_normalize('<p>Don&#39;t <b>panic</b></p>') = 'don t panic', 'normalize: tags and entities');
SELECT FROM pg_temp.ok(public.muted_text_normalize('“café” — déjà vu') = 'café déjà vu', 'normalize: keeps accented letters, drops curly quotes and dashes');
SELECT FROM pg_temp.ok(public.muted_words_match(public.muted_text_normalize('#Election night'), ARRAY['election']), 'match: a hashtag');
SELECT FROM pg_temp.ok(NOT public.muted_words_match(public.muted_text_normalize('the elections'), ARRAY['election']), 'match: whole words only');
SELECT FROM pg_temp.ok(public.muted_words_match('spoilers severance s2', ARRAY['spoilers severance']), 'match: a phrase');
SELECT FROM pg_temp.ok(NOT public.muted_words_match('severance spoilers', ARRAY['spoilers severance']), 'match: a phrase in order');

-- ---------------------------------------------------------------------------
-- People. A is new. B posts a lot, C a little, D blocked A, E is followed.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada23@test.local'), (:B, 'ben23@test.local'), (:C, 'cat23@test.local'),
  (:D, 'dan23@test.local'), (:E, 'eve23@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada23'), (:B, 'ben23'), (:C, 'cat23'), (:D, 'dan23'), (:E, 'eve23');
INSERT INTO public.profile_private (user_id) VALUES (:A)
  ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.follows (follower_id, following_id) VALUES (:A, :E);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:D, :A);

SELECT FROM pg_temp.ok((SELECT welcomed_at IS NULL FROM profile_private WHERE user_id = :A), 'first run: a new account hasn''t been welcomed');

INSERT INTO public.communities (id, name, display_name, member_count, join_type, is_nsfw) VALUES
  (:K1, 'quiet23', 'Quiet', 900, 'open', false),
  (:K2, 'busy23', 'Busy', 10, 'open', false),
  (:K3, 'paid23', 'Paid', 5000, 'paid', false),
  (:K4, 'late23', 'Late', 4000, 'open', true);

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at, community_id) VALUES
  (:P1, :B, '<p>Election night again</p>', now() - interval '2 hours', :K2),
  (:P2, :B, '<p>Spoilers: <b>Severance</b> finale</p>', now() - interval '3 hours', :K2),
  (:P3, :C, '<p>A quiet walk</p>', now() - interval '1 hour', NULL),
  (:P4, :D, '<p>dan posts</p>', now() - interval '1 hour', NULL),
  (:P5, :D, '<p>dan posts more</p>', now() - interval '2 hour', NULL),
  (:P6, :A, '<p>my election thoughts</p>', now() - interval '1 hour', NULL);
INSERT INTO fragments (user_id, content, published_at) VALUES
  (:E, '<p>eve one</p>', now() - interval '1 hour'),
  (:E, '<p>eve two</p>', now() - interval '1 hour'),
  (:E, '<p>eve three</p>', now() - interval '1 hour');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 1. Welcome suggestions
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) FROM welcome_communities(10) WHERE id IN (:K1, :K2, :K3, :K4)) = ARRAY[:K2, :K1]::uuid[],
  'welcome: active communities first, no paid ones, no NSFW without the opt-in');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) FROM welcome_people(20) WHERE id IN (:A, :B, :C, :D, :E)) = ARRAY[:B, :C]::uuid[],
  'welcome: the most active people, not followed, blocked or yourself');
SELECT FROM pg_temp.ok((SELECT count(*) FROM welcome_people(1)) = 1, 'welcome: the limit holds');
RESET ROLE;

INSERT INTO public.community_members (user_id, community_id) VALUES (:A, :K2);
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM welcome_communities(10) WHERE id = :K2),
  'welcome: not communities you''ve joined');
UPDATE profile_private SET welcomed_at = now() WHERE user_id = :A;
SELECT FROM pg_temp.ok((SELECT welcomed_at IS NOT NULL FROM profile_private WHERE user_id = :A), 'first run: the owner marks it shown');
RESET ROLE;
DELETE FROM public.community_members WHERE user_id = :A AND community_id = :K2;

-- ---------------------------------------------------------------------------
-- 2. Muted words: owner only
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
INSERT INTO muted_words (user_id, phrase) VALUES (:A, 'Election');
INSERT INTO muted_words (user_id, phrase, expires_at) VALUES (:A, 'spoilers: severance', now() + interval '1 day');
INSERT INTO muted_words (user_id, phrase, expires_at) VALUES (:A, 'walk', now() - interval '1 minute');
SELECT FROM pg_temp.ok((SELECT count(*) FROM muted_words) = 3, 'muted words: you see your own');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO muted_words (user_id, phrase) VALUES (%L, %L)', :A, 'ELECTION!')),
  'muted words: the same words twice are refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO muted_words (user_id, phrase) VALUES (%L, %L)', :A, '?!')),
  'muted words: punctuation alone is refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO muted_words (user_id, phrase) VALUES (%L, %L)', :A, repeat('x', 101))),
  'muted words: at most 100 characters');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO muted_words (user_id, phrase) VALUES (%L, %L)', :B, 'sneaky')),
  'muted words: not for someone else');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE muted_words SET phrase = %L', 'x')),
  'muted words: no edits');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) FROM muted_words) = 0, 'muted words: private to their owner');
DELETE FROM muted_words;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT count(*) FROM muted_words WHERE user_id = :A) = 3, 'muted words: nobody else can remove them');

-- ---------------------------------------------------------------------------
-- 3. Which posts they hide
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(x ORDER BY x) FROM fragments_with_muted_words(ARRAY[:P1, :P2, :P3, :P6]::uuid[]) x)
    = ARRAY[:P1, :P2]::uuid[],
  'posts: muted words and phrases hide posts; expired ones and your own posts don''t');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments_with_muted_words(ARRAY[:P1, :P2]::uuid[])),
  'posts: someone else''s muted words don''t hide anything from you');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 4. Notifications
-- ---------------------------------------------------------------------------
SET ROLE service_role;
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:M1, :P6, :B, 'Another election take'),
  (:M2, :P6, :C, 'Nice one');
INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id) VALUES
  (:A, :B, 'comment', :P6, :M1),
  (:A, :C, 'comment', :P6, :M2),
  (:A, :B, 'reaction', :P6, NULL),
  (:A, :B, 'mention', :P2, NULL);
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE user_id = :A) = 2,
  'notifications: a muted comment and a muted post by someone else are hidden');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM notifications WHERE type = 'reaction' AND fragment_id = :P6),
  'notifications: your own post with a muted word still shows its reactions');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE user_id = :A AND read = false) = 2,
  'notifications: unread counts leave them out too');
DELETE FROM muted_words WHERE normalized = 'election';
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE user_id = :A) = 3,
  'notifications: unmuting shows them again');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  NOT public.notification_hits_muted_word((SELECT id FROM notifications WHERE comment_id = :M1 LIMIT 1)),
  'notifications: nobody can check someone else''s notification');
RESET ROLE;

SET ROLE service_role;
SELECT FROM pg_temp.ok(public.muted_word_hit_for(:A, :P2, NULL), 'server: a muted post');
SELECT FROM pg_temp.ok(NOT public.muted_word_hit_for(:A, :P6, :M2), 'server: a comment without muted words');
SELECT FROM pg_temp.ok(NOT public.muted_word_hit_for(:B, :P2, NULL), 'server: no words, no hit');
RESET ROLE;

-- Clean up
DELETE FROM public.notifications WHERE user_id = :A;
DELETE FROM public.fragment_comments WHERE id IN (:M1, :M2);
DELETE FROM public.fragments WHERE user_id IN (:A, :B, :C, :D, :E);
DELETE FROM public.communities WHERE id IN (:K1, :K2, :K3, :K4);
DELETE FROM public.profiles WHERE id IN (:A, :B, :C, :D, :E);
DELETE FROM auth.users WHERE id IN (:A, :B, :C, :D, :E);
