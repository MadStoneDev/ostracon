-- Before 036 on the replay database (scripts/test-db.sh): production's
-- history, 001-035 without 019 and with 029's F.32 copy, then its F.33 copy.
-- Checks the database is in production's state (F.38): the same columns,
-- nothing unique per person and post, and saving a reaction fails with
-- 42P10. Then leaves duplicates for 036 to clear (a database like that can
-- hold them).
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
\set DUP '''f9f9f9f9-0000-0000-0000-000000036002'''

SELECT FROM pg_temp.ok(
  (SELECT string_agg(column_name, ', ' ORDER BY ordinal_position) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fragment_reactions')
    = 'id, fragment_id, user_id, type, created_at, reaction_key',
  'replay: fragment_reactions has production''s columns');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'fragments' AND column_name = 'is_sensitive')
  AND EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'fragments' AND column_name = 'revision'),
  'replay: fragments has is_sensitive and revision, as production');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_index
    WHERE indrelid = 'public.fragment_reactions'::regclass AND indisunique) = 1,
  'replay: only the id is unique (029 dropped reaction_set and 010''s index with it)');

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada36@test.local'), (:B, 'ben36@test.local'), (:C, 'cat36@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada36'), (:B, 'ben36'), (:C, 'cat36');
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:DUP, :A, '<p>post</p>', now() - interval '1 hour');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT set_fragment_reaction_as(%L, %L, 'hug')$q$, :B, :DUP)) = '42P10',
  'replay: saving a reaction fails with 42P10, as on production');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT * FROM react_to_fragment_as(%L, %L, 'hug')$q$, :B, :DUP)) = '42P10',
  'replay: so does react_to_fragment_as (the site''s path)');
RESET ROLE;

-- Two rows for one person, which the missing constraint allows.
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  (:DUP, :C, 'cry', now() - interval '10 minutes'),
  (:DUP, :C, 'pensive', now() - interval '5 minutes'),
  (:DUP, :B, 'hug', now() - interval '5 minutes');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragment_reactions WHERE fragment_id = :DUP AND user_id = :C) = 2,
  'replay: a person can end up with two reactions on a post');
