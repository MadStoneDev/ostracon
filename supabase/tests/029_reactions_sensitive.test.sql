-- Tests for supabase/migrations/029_reactions_sensitive.sql. Run by
-- scripts/test-db.sh after 029 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000029001'''
\set B '''aaaaaaaa-0000-0000-0000-000000029002'''
\set C '''aaaaaaaa-0000-0000-0000-000000029003'''
\set D '''aaaaaaaa-0000-0000-0000-000000029004'''
\set E '''aaaaaaaa-0000-0000-0000-000000029005'''
\set POST '''f9f9f9f9-0000-0000-0000-000000029001'''
\set SENS '''f9f9f9f9-0000-0000-0000-000000029002'''
\set LATER '''f9f9f9f9-0000-0000-0000-000000029003'''
\set QUOTE '''f9f9f9f9-0000-0000-0000-000000029004'''
\set HOT1 '''f9f9f9f9-0000-0000-0000-000000029005'''
\set HOT2 '''f9f9f9f9-0000-0000-0000-000000029006'''

-- ---------------------------------------------------------------------------
-- Schema and the old data
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'fragment_reactions' AND column_name = 'reaction_set')
  AND to_regprocedure('public.reaction_set_for(text, boolean)') IS NULL,
  'schema: no reaction sets any more');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions)
  AND NOT EXISTS (SELECT 1 FROM notifications WHERE type IN ('reaction', 'like')),
  'data: the old test reactions and their notifications are gone');
SELECT FROM pg_temp.ok(
  (SELECT column_default FROM information_schema.columns
    WHERE table_name = 'fragments' AND column_name = 'is_sensitive') = 'false'
  AND (SELECT is_nullable FROM information_schema.columns
        WHERE table_name = 'fragments' AND column_name = 'is_sensitive') = 'NO',
  'schema: fragments.is_sensitive, default false');
SELECT FROM pg_temp.ok(
  array_length(reaction_keys(), 1) = 31
  AND (SELECT count(DISTINCT k) FROM unnest(reaction_keys()) k) = 31
  AND NOT EXISTS (SELECT 1 FROM unnest(reaction_keys()) k WHERE reaction_group(k) IS NULL),
  'set: 31 distinct keys, each in a group');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(k ORDER BY k) FROM unnest(reaction_keys()) k WHERE reaction_fits_sensitive(k))
    = (SELECT array_agg(k ORDER BY k) FROM unnest(ARRAY[
        'hug', 'red_heart', 'white_heart', 'pray', 'muscle', 'seedling',
        'pensive', 'smiling_tear', 'cry', 'exhale', 'melting', 'hundred']) k)
  AND NOT reaction_fits_sensitive(NULL) AND NOT reaction_fits_sensitive('nope'),
  'set: Support and Relate are the sensitive groups');
SELECT FROM pg_temp.ok(
  (SELECT pg_get_function_result('public.fragment_reaction_summaries(uuid[])'::regprocedure))
    = 'TABLE(fragment_id uuid, is_sensitive boolean, total integer, top jsonb, viewer_reaction text, viewer_count integer)',
  'schema: summaries carry is_sensitive, total, top, the viewer''s reaction and its count');

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada29@test.local'), (:B, 'ben29@test.local'), (:C, 'cat29@test.local'),
  (:D, 'dan29@test.local'), (:E, 'eve29@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada29'), (:B, 'ben29'), (:C, 'cat29'), (:D, 'dan29'), (:E, 'eve29');
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:POST, :A, '<p>post</p>', now() - interval '1 hour');
INSERT INTO fragments (id, user_id, content, published_at, is_sensitive) VALUES
  (:SENS, :A, '<p>sensitive</p>', now() - interval '1 hour', true);
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:LATER, :A, '<p>later</p>', now() - interval '1 hour');

-- ---------------------------------------------------------------------------
-- Only known keys
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'vent.hug')$q$,
    :POST, :B)) IN ('23514', '22023')
  AND pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, '🫂')$q$,
    :POST, :B)) IN ('23514', '22023'),
  'keys: an old key or a raw emoji can''t be saved');
ALTER TABLE fragment_reactions DISABLE TRIGGER trg_check_fragment_reaction;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'nope')$q$,
    :POST, :B)) = '23514',
  'keys: the check constraint refuses unknown keys on its own');
ALTER TABLE fragment_reactions ENABLE TRIGGER trg_check_fragment_reaction;

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'vent.hug')$q$, :POST)) = '22023',
  'keys: set_fragment_reaction refuses an unknown key');

-- ---------------------------------------------------------------------------
-- One reaction per person per post
-- ---------------------------------------------------------------------------
SELECT set_fragment_reaction(:POST, 'joy');
SELECT set_fragment_reaction(:POST, 'hug');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B) = ARRAY['hug'],
  'one: picking another replaces it');
SELECT FROM pg_temp.ok(
  set_fragment_reaction(:POST, 'hug') = 'hug'
  AND (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B) = 1,
  'one: picking the same one again changes nothing');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'fire')$q$,
    :POST, :B)) = '23505',
  'one: a second row for the same person and post is refused');
SELECT set_fragment_reaction(:POST, NULL);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B),
  'one: null removes it');

-- ---------------------------------------------------------------------------
-- Summaries: total, top four, yours
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user(:B); SELECT set_fragment_reaction(:POST, 'fire');
SELECT pg_temp.as_user(:C); SELECT set_fragment_reaction(:POST, 'fire');
SELECT pg_temp.as_user(:D); SELECT set_fragment_reaction(:POST, 'joy');
SELECT pg_temp.as_user(:E); SELECT set_fragment_reaction(:POST, 'hug');
SELECT pg_temp.as_user(:A); SELECT set_fragment_reaction(:POST, 'eyes');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT total FROM fragment_reaction_summaries(ARRAY[:POST]::uuid[])) = 5
  AND (SELECT viewer_reaction FROM fragment_reaction_summaries(ARRAY[:POST]::uuid[])) = 'fire'
  AND (SELECT viewer_count FROM fragment_reaction_summaries(ARRAY[:POST]::uuid[])) = 2
  AND (SELECT NOT is_sensitive FROM fragment_reaction_summaries(ARRAY[:POST]::uuid[])),
  'summary: total, your reaction and its count, not sensitive');
SELECT FROM pg_temp.ok(
  (SELECT top FROM fragment_reaction_summaries(ARRAY[:POST]::uuid[]))
    = '[{"key": "fire", "count": 2}, {"key": "hug", "count": 1}, {"key": "joy", "count": 1}, {"key": "eyes", "count": 1}]'::jsonb,
  'summary: top four, most used first, ties in picker order');
SELECT FROM pg_temp.ok(
  (SELECT top = '[]'::jsonb AND total = 0 AND viewer_reaction IS NULL AND viewer_count = 0 AND is_sensitive
     FROM fragment_reaction_summaries(ARRAY[:SENS]::uuid[])),
  'summary: a post with no reactions');

-- ---------------------------------------------------------------------------
-- Who reacted: by key, counted per key
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  fragment_people_counts(:POST)
    = '{"comments": 0, "reposts": 0, "reactions": 5, "fire": 2, "hug": 1, "joy": 1, "eyes": 1}'::jsonb,
  'people: counts for each reaction left, plus comments and reposts');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username ORDER BY username) FROM fragment_people(:POST, 'fire')) = ARRAY['ben29', 'cat29']
  AND NOT EXISTS (SELECT 1 FROM fragment_people(:POST, 'cry'))
  AND NOT EXISTS (SELECT 1 FROM fragment_people(:POST, 'nonsense')),
  'people: one key''s people; an unused or unknown key is empty');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_people(:POST, 'reactions')) = 5
  AND (SELECT bool_and(reaction_key IS NOT NULL) FROM fragment_people(:POST, 'reactions'))
  AND (SELECT bool_and(reaction_key = 'fire') FROM fragment_people(:POST, 'fire')),
  'people: the All tab lists everyone who reacted, each with their reaction');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Sensitive posts: Support and Relate only
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  set_fragment_reaction(:SENS, 'hug') = 'hug'
  AND set_fragment_reaction(:SENS, 'hundred') = 'hundred',
  'sensitive: Support and Relate are accepted');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'joy')$q$, :SENS)) = '22023'
  AND pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'angry')$q$, :SENS)) = '22023'
  AND pg_temp.fails(format($q$SELECT set_fragment_reaction(%L, 'thumbs_up')$q$, :SENS)) = '22023',
  'sensitive: other groups are refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE fragment_reactions SET reaction_key = 'fire' WHERE fragment_id = %L AND user_id = %L$q$,
    :SENS, :B)) = '22023',
  'sensitive: switching a row directly to another group is refused too');
RESET ROLE;
SELECT FROM pg_temp.ok(
  NOT fragment_is_repostable(:SENS) AND fragment_is_repostable(:POST),
  'sensitive: can''t be reposted or quoted');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :C, :SENS)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, published_at, quote_of) VALUES (%L, '<p>q</p>', now(), %L)$q$,
    :C, :SENS)) = '23514',
  'sensitive: the database refuses a repost or a quote');

-- ---------------------------------------------------------------------------
-- Marked sensitive after publishing
-- ---------------------------------------------------------------------------
-- LATER: B 🫂 (support), C 😂 (funny), D 😢 (relate), E 😠 (fed up); each
-- notifies A. C reposts it; E quotes it.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B); SELECT set_fragment_reaction(:LATER, 'hug');
SELECT create_notification(:A, 'reaction', :LATER);
SELECT pg_temp.as_user(:C); SELECT set_fragment_reaction(:LATER, 'joy');
SELECT create_notification(:A, 'reaction', :LATER);
SELECT pg_temp.as_user(:D); SELECT set_fragment_reaction(:LATER, 'cry');
SELECT create_notification(:A, 'reaction', :LATER);
SELECT pg_temp.as_user(:E); SELECT set_fragment_reaction(:LATER, 'angry');
SELECT create_notification(:A, 'reaction', :LATER);
RESET ROLE;
INSERT INTO reposts (user_id, original_fragment_id) VALUES (:C, :LATER);
INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES (:A, :C, 'repost', :LATER);
INSERT INTO fragments (id, user_id, content, published_at, quote_of) VALUES
  (:QUOTE, :E, '<p>quoting</p>', now(), :LATER);

SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key ORDER BY reaction_key) FROM notifications
    WHERE user_id = :A AND type = 'reaction' AND fragment_id = :LATER) = ARRAY['angry', 'cry', 'hug', 'joy'],
  'notifications: each reaction notification names its key');

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT quote_available FROM fragment_post_extras(ARRAY[:QUOTE]::uuid[])),
  'quote: shows before the original is marked sensitive');
RESET ROLE;

UPDATE fragments SET is_sensitive = true WHERE id = :LATER;

SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key ORDER BY reaction_key) FROM fragment_reactions WHERE fragment_id = :LATER)
    = ARRAY['cry', 'hug'],
  'marked: reactions outside Support and Relate are removed');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key ORDER BY reaction_key) FROM notifications
    WHERE user_id = :A AND type = 'reaction' AND fragment_id = :LATER) = ARRAY['cry', 'hug'],
  'marked: and their notifications');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM reposts WHERE original_fragment_id = :LATER)
  AND NOT EXISTS (SELECT 1 FROM notifications WHERE type = 'repost' AND fragment_id = :LATER),
  'marked: reposts (and their notifications) are removed');
SELECT FROM pg_temp.ok(
  (SELECT quote_hidden FROM fragments WHERE id = :QUOTE),
  'marked: quotes of it are hidden');
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT NOT quote_available FROM fragment_post_extras(ARRAY[:QUOTE]::uuid[])),
  'marked: a hidden quote''s card is unavailable');
RESET ROLE;

-- Turned off again: nothing comes back, and quoting works again.
UPDATE fragments SET is_sensitive = false WHERE id = :LATER;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :LATER) = 2
  AND (SELECT quote_hidden FROM fragments WHERE id = :QUOTE)
  AND fragment_is_repostable(:LATER),
  'unmarked: removed reactions and hidden quotes stay that way');
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT NOT quote_available FROM fragment_post_extras(ARRAY[:QUOTE]::uuid[])),
  'unmarked: the old quote stays hidden');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Hot leaves sensitive posts out
-- ---------------------------------------------------------------------------
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:HOT1, :A, '<p>hot one</p>', now() - interval '2 hours'),
  (:HOT2, :A, '<p>hot two</p>', now() - interval '2 hours');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES
  (:HOT1, :B, 'hug'), (:HOT1, :C, 'cry'), (:HOT2, :B, 'hug'), (:HOT2, :C, 'cry');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM hot_candidates() WHERE id = :HOT1)
  AND EXISTS (SELECT 1 FROM hot_candidates() WHERE id = :HOT2),
  'hot: both posts rank while neither is sensitive');
RESET ROLE;

UPDATE fragments SET is_sensitive = true WHERE id = :HOT2;

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM hot_candidates() WHERE id = :HOT1)
  AND NOT EXISTS (SELECT 1 FROM hot_candidates() WHERE id = :HOT2)
  AND NOT EXISTS (SELECT 1 FROM hot_candidates() WHERE id = :SENS),
  'hot: sensitive posts aren''t ranked');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(v) FROM feed_hot_visible(ARRAY[:HOT1, :HOT2]::uuid[]) v) = ARRAY[:HOT1]::uuid[],
  'hot: a post marked sensitive after ranking is dropped when shown');
RESET ROLE;

\echo '029_reactions_sensitive: all passed'
