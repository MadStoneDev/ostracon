-- Tests for supabase/migrations/036_repair_reactions.sql. Run by
-- scripts/test-db.sh twice:
--   * on the main database, after 001-035 (with 029's F.32 copy, then its
--     F.33 copy, as production ran them) and 036 run twice;
--   * on the replay database (production's history: 019 never ran), after
--     036_repair_reactions.replay.pre.sql showed the 42P10 and left
--     duplicates, and 036 ran twice.
-- Either way, saving a reaction must work through the functions the site
-- calls.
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

CREATE FUNCTION pg_temp.fails(sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

\set A '''aaaaaaaa-0000-0000-0000-000000036001'''
\set B '''aaaaaaaa-0000-0000-0000-000000036002'''
\set C '''aaaaaaaa-0000-0000-0000-000000036003'''
\set POST '''f9f9f9f9-0000-0000-0000-000000036001'''
\set DUP '''f9f9f9f9-0000-0000-0000-000000036002'''

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM pg_constraint
           WHERE conrelid = 'public.fragment_reactions'::regclass
             AND conname = 'fragment_reactions_one_per_post' AND contype = 'u'
             AND pg_get_constraintdef(oid) = 'UNIQUE (fragment_id, user_id)'),
  'schema: unique constraint fragment_reactions_one_per_post (fragment_id, user_id)');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_index
    WHERE indrelid = 'public.fragment_reactions'::regclass AND indisunique) = 2,
  'schema: the only unique rules are the id and one per person and post');
SELECT FROM pg_temp.ok(
  to_regclass('public.idx_fragment_reactions_fragment_key_recent') IS NOT NULL
  AND to_regclass('public.fragment_reactions_one_per_set') IS NULL,
  'schema: 019''s people-sheet index, and no one-per-set index');
SELECT FROM pg_temp.ok(
  (SELECT string_agg(column_name, ', ' ORDER BY ordinal_position) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fragment_reactions')
    = 'id, fragment_id, user_id, type, created_at, reaction_key',
  'schema: columns as 029 left them (type stays: 029 never dropped it)');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM pg_constraint
           WHERE conrelid = 'public.fragment_reactions'::regclass
             AND conname = 'fragment_reactions_reaction_key_valid'),
  'schema: the key check is still there');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions GROUP BY fragment_id, user_id HAVING count(*) > 1),
  'data: no one has two reactions on a post');

-- The replay left two reactions from C on DUP (an older 'cry', a newer
-- 'pensive'): the newer one stays.
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE id = :DUP)
  OR (SELECT array_agg(reaction_key) FROM fragment_reactions
       WHERE fragment_id = :DUP AND user_id = :C) = ARRAY['pensive'],
  'data: of two reactions on a post, the latest stays');

-- ---------------------------------------------------------------------------
-- Saving, switching and removing, as the site does it
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada36@test.local'), (:B, 'ben36@test.local')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada36'), (:B, 'ben36')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:POST, :A, '<p>post</p>', now() - interval '1 hour');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  set_fragment_reaction_as(:B, :POST, 'hug') = 'hug',
  'save: set_fragment_reaction_as saves a reaction (no 42P10)');
SELECT FROM pg_temp.ok(
  set_fragment_reaction_as(:B, :POST, 'joy') = 'joy',
  'save: picking another one replaces it (ON CONFLICT)');
SELECT FROM pg_temp.ok(
  (SELECT previous FROM react_to_fragment_as(:B, :POST, 'fire')) = 'joy'
  AND (SELECT viewer_reaction FROM react_to_fragment_as(:B, :POST, 'fire')) = 'fire',
  'save: react_to_fragment_as switches and returns the new counts');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(reaction_key) FROM fragment_reactions WHERE fragment_id = :POST AND user_id = :B)
    = ARRAY['fire'],
  'save: still one row for the person');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, 'clap')$q$,
    :POST, :B)) = '23505',
  'save: a second row for the same person and post is refused');
SET ROLE service_role;
SELECT FROM pg_temp.ok(
  set_fragment_reaction_as(:B, :POST, NULL) IS NULL,
  'save: null removes it');
RESET ROLE;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :POST),
  'save: removed');

-- Leave nothing behind for the tests after this one.
DELETE FROM notifications WHERE fragment_id = :POST;
DELETE FROM fragments WHERE id = :POST;
