-- Tests for supabase/migrations/009_stories.sql. Run by scripts/test-db.sh
-- after 009 has been applied twice (and 009_stories.pre.sql before it).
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

\set ANON '''00000000-0000-4000-a000-00000000a404'''
\set PA '''aaaaaaaa-0000-0000-0000-0000000009a1'''
\set PR '''aaaaaaaa-0000-0000-0000-0000000009a2'''

-- ===========================================================================
-- 0. Carry-over (fixture in 009_stories.pre.sql; 009 ran twice)
-- ===========================================================================
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM stories WHERE user_id = :PA) = 2,
  'carry-over: one story per series, none added by the second run');
SELECT FROM pg_temp.ok(
  (SELECT title = 'The Lighthouse' AND is_nsfw AND content_warning IS NULL
     FROM stories WHERE user_id = :PA AND legacy_series_slug = 'the-lighthouse'),
  'carry-over: title from the newest part; NSFW when every part was; mixed warnings dropped');
SELECT FROM pg_temp.ok(
  (SELECT title = 'Salt' AND NOT is_nsfw AND content_warning = 'loss' AND status = 'ongoing'
     FROM stories WHERE user_id = :PA AND legacy_series_slug = 'salt'),
  'carry-over: a shared content warning carries over');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(title ORDER BY chapter_position) = ARRAY['First', 'Second', 'Third']
          AND array_agg(chapter_position ORDER BY chapter_position) = ARRAY[1, 2, 3]
          AND bool_and(post_type = 'story' AND series_slug IS NULL AND series_title IS NULL
                       AND series_position IS NULL)
     FROM fragments
    WHERE story_id = (SELECT id FROM stories WHERE legacy_series_slug = 'the-lighthouse')),
  'carry-over: parts become chapters in part order, series cleared');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(updated_at = '2026-01-01T00:00:00Z') FROM fragments
    WHERE story_id = (SELECT id FROM stories WHERE legacy_series_slug = 'the-lighthouse')),
  'carry-over: chapters keep their updated_at');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 AND bool_or(is_draft) FROM fragments
    WHERE story_id = (SELECT id FROM stories WHERE legacy_series_slug = 'salt')),
  'carry-over: drafts come along as draft chapters');
SELECT FROM pg_temp.ok(
  (SELECT post_type = 'vent' AND story_id IS NULL FROM fragments
    WHERE id = 'f9f9f9f9-0000-0000-0000-0000000000c1'),
  'carry-over: other posts are vents, untouched');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM story_follows
           WHERE user_id = :PR
             AND story_id = (SELECT id FROM stories WHERE legacy_series_slug = 'the-lighthouse'))
  AND NOT EXISTS (SELECT 1 FROM series_follows WHERE author_id = :PA),
  'carry-over: series followers follow the story');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE series_slug IS NOT NULL AND post_type <> 'thread')
  AND NOT EXISTS (SELECT 1 FROM fragments WHERE story_id IS NOT NULL AND post_type <> 'story'),
  'post types line up with series and stories');

-- ===========================================================================
-- 1. Stories and chapter rules
-- ===========================================================================
\set A '''aaaaaaaa-0000-0000-0000-0000000009f1'''
\set B '''aaaaaaaa-0000-0000-0000-0000000009f2'''
\set C '''aaaaaaaa-0000-0000-0000-0000000009f3'''
\set S1 '''59595959-0000-0000-0000-000000000101'''
\set S2 '''59595959-0000-0000-0000-000000000102'''
\set S3 '''59595959-0000-0000-0000-000000000103'''
\set K1 '''f9f9f9f9-0000-0000-0000-000000000101'''
\set K2 '''f9f9f9f9-0000-0000-0000-000000000102'''
\set K3 '''f9f9f9f9-0000-0000-0000-000000000103'''
\set KD '''f9f9f9f9-0000-0000-0000-000000000104'''
\set KN '''f9f9f9f9-0000-0000-0000-000000000105'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada9@test.local'), (:B, 'ben9@test.local'), (:C, 'cat9@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada9'), (:B, 'ben9'), (:C, 'cat9');
INSERT INTO public.profile_private (user_id, date_of_birth) VALUES
  (:A, '1990-01-01'), (:B, '1990-01-01'), (:C, '1990-01-01')
ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth;

SET ROLE service_role;
INSERT INTO stories (id, user_id, title, blurb) VALUES
  (:S1, :A, 'Salt and Rope', 'A short blurb.'),
  (:S2, :A, 'Unpublished', NULL);
INSERT INTO stories (id, user_id, title, is_nsfw) VALUES (:S3, :A, 'After Dark', true);
-- Positions fill in at the end.
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, published_at)
  VALUES (:K1, :A, '<p>c1</p>', 'One', 'story', :S1, now());
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, published_at)
  VALUES (:K2, :A, '<p>c2</p>', 'Two', 'story', :S1, now());
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, published_at)
  VALUES (:K3, :A, '<p>c3</p>', 'Three', 'story', :S1, now() + interval '1 day');
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, is_draft)
  VALUES (:KD, :A, '<p>draft</p>', 'Draft', 'story', :S2, true);
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, is_nsfw, published_at)
  VALUES (:KN, :A, '<p>hot</p>', 'Hot', 'story', :S3, true, now());
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT array_agg(chapter_position ORDER BY created_at, id) FROM fragments WHERE story_id = :S1)
    = ARRAY[1, 2, 3],
  'chapters: new chapters go at the end');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO stories (user_id, title) VALUES (%L, 'Hidden')$q$, :ANON)) = '23514',
  'stories: never anonymous');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO stories (user_id, title, blurb) VALUES (%L, 'Long', %L)$q$, :A, repeat('x', 301))) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO stories (user_id, title) VALUES (%L, ' padded ')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO stories (user_id, title, status) VALUES (%L, 'S', 'abandoned')$q$, :A)) = '23514',
  'stories: blurb up to 300, trimmed title, known status');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, post_type, story_id, is_anonymous, published_at) VALUES (%L, 'x', 'story', %L, true, now())$q$, :A, :S1)) = '23514',
  'chapters: never anonymous');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, post_type, story_id) VALUES (%L, 'x', 'story', %L)$q$, :B, :S1)) = '42501',
  'chapters: only the story''s author can add one');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, post_type) VALUES (%L, 'x', 'story')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, story_id) VALUES (%L, 'x', %L)$q$, :A, :S1)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, series_slug, series_title) VALUES (%L, 'x', 'a-thread', 'A thread')$q$, :A)) = '23514'
  AND pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, post_type) VALUES (%L, 'x', 'poem')$q$, :A)) = '23514',
  'post types: story needs a story, a series is a thread, nothing else');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragments (user_id, content, post_type, series_slug, series_title) VALUES (%L, 'x', 'thread', 'a-thread', 'A thread')$q$, :A)) IS NULL,
  'post types: threads still work');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE fragments SET chapter_position = 1 WHERE id = %L$q$, :K2)) = '23505',
  'chapters: one chapter per position');

-- Reorder: every chapter once, swaps in one go.
SELECT reorder_story_chapters(:S1, ARRAY[:K3, :K1, :K2]::uuid[]);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY chapter_position) FROM fragments WHERE story_id = :S1)
    = ARRAY[:K3, :K1, :K2]::uuid[],
  'reorder: chapters take the new order');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT reorder_story_chapters(%L, ARRAY[%L, %L]::uuid[])$q$, :S1, :K1, :K2)) = '22023'
  AND pg_temp.fails(format($q$SELECT reorder_story_chapters(%L, ARRAY[%L, %L, %L]::uuid[])$q$, :S1, :K1, :K1, :K2)) = '22023'
  AND pg_temp.fails(format($q$SELECT reorder_story_chapters(%L, ARRAY[%L, %L, %L]::uuid[])$q$, :S1, :K1, :K2, :KD)) = '22023',
  'reorder: missing, repeated or foreign chapters are refused');
SELECT reorder_story_chapters(:S1, ARRAY[:K1, :K2, :K3]::uuid[]);
RESET ROLE;

-- ===========================================================================
-- 2. Who sees what
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO stories (user_id, title) VALUES (%L, 'Mine')$q$, :B)) = '42501'
  AND pg_temp.fails(format($q$UPDATE stories SET title = 'Taken' WHERE id = %L$q$, :S1)) = '42501'
  AND pg_temp.fails(format($q$SELECT reorder_story_chapters(%L, ARRAY[%L, %L, %L]::uuid[])$q$, :S1, :K1, :K2, :K3)) = '42501',
  'writes: users can''t write stories or reorder directly');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM stories WHERE id = :S1),
  'read: a story with a published chapter is visible');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM stories WHERE id = :S2),
  'read: a story with only drafts is hidden from others');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM stories WHERE id = :S3),
  'read: an NSFW story is hidden without the opt-in');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragments WHERE story_id = :S1) = 2,
  'read: scheduled chapters stay hidden');
RESET ROLE;

UPDATE profile_private SET show_nsfw = true WHERE user_id = :B;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM stories WHERE id = :S3),
  'read: an NSFW story shows once opted in');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM stories WHERE id IN (:S1, :S2, :S3)) = 3,
  'read: authors see all their stories');
RESET ROLE;

-- ===========================================================================
-- 3. Following
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_follows (user_id, story_id) VALUES (%L, %L)$q$, :B, :S1)) IS NULL,
  'follow: a story you can see');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_follows (user_id, story_id) VALUES (%L, %L)$q$, :B, :S2)) = '42501'
  AND pg_temp.fails(format($q$INSERT INTO story_follows (user_id, story_id) VALUES (%L, %L)$q$, :C, :S1)) = '42501',
  'follow: not a hidden story, not for someone else');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_follows (user_id, story_id) VALUES (%L, %L)$q$, :A, :S1)) = '42501',
  'follow: not your own story');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM story_follows WHERE user_id = :B),
  'follow: you see only your own follows');
RESET ROLE;

-- ===========================================================================
-- 4. Reading
-- ===========================================================================
SET ROLE service_role;
-- The story is taken from the chapter, whatever was sent.
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (:B, :K1, :S2);
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (:C, :K1, :S1);
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (:B, :K2, :S1);
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (:B, :K1, :S1)
  ON CONFLICT (user_id, fragment_id) DO NOTHING;
-- The author's own reads don't count.
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (:A, :K1, :S1);
INSERT INTO story_progress (user_id, story_id, fragment_id, position) VALUES (:B, :S1, :K2, 0.5);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (%L, 'f9f9f9f9-0000-0000-0000-0000000000c1', %L)$q$, :B, :S1)) = '23514',
  'reads: only story chapters');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_progress (user_id, story_id, position) VALUES (%L, %L, 1.5)$q$, :C, :S1)) = '23514',
  'progress: position is 0 to 1');
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT story_id = :S1 FROM story_chapter_reads WHERE user_id = :B AND fragment_id = :K1),
  'reads: the story comes from the chapter');
SELECT FROM pg_temp.ok(
  (SELECT read_count = 3 FROM stories WHERE id = :S1),
  'reads: first reads by others count; repeats and the author don''t');

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM story_chapter_reads) = 2
  AND (SELECT count(*) FROM story_progress) = 1,
  'reads: users see only their own reads and progress');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO story_chapter_reads (user_id, fragment_id, story_id) VALUES (%L, %L, %L)$q$, :B, :K2, :S1)) = '42501'
  AND pg_temp.fails(format($q$UPDATE story_progress SET position = 1 WHERE user_id = %L$q$, :B)) = '42501',
  'reads: users can''t write them directly');
RESET ROLE;

-- ===========================================================================
-- 5. Deleting
-- ===========================================================================
SET ROLE service_role;
DELETE FROM stories WHERE id = :S1;
RESET ROLE;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE id IN (:K1, :K2, :K3))
  AND NOT EXISTS (SELECT 1 FROM story_follows WHERE story_id = :S1)
  AND NOT EXISTS (SELECT 1 FROM story_chapter_reads WHERE story_id = :S1),
  'delete: a story takes its chapters, follows and reads with it');

SELECT FROM pg_temp.ok(true, '009 tests complete');
