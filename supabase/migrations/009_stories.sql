-- ============================================================================
-- 009_stories
--
-- Phase D, prompt 3: Stories.
--
--   1. stories: title, blurb (max 300), optional cover, status (ongoing /
--      complete / hiatus), NSFW and content warning for every chapter, and an
--      optional community. Never anonymous. Written by the server only
--      (src/lib/server/stories.ts); readable by the author, staff, and anyone
--      who can see at least one of its published chapters (row-level security
--      on fragments decides that), with the NSFW opt-in applied.
--   2. Chapters are posts: fragments.story_id + chapter_position, and
--      fragments.post_type = 'story'. post_type is 'vent' (a normal post),
--      'thread' (a quick thread: series_slug, the old series) or 'story'.
--      The Story reaction set (Phase D.4) follows post_type.
--   3. story_follows: follow a story (replaces series_follows for stories).
--   4. Reading: story_chapter_reads (read/unread markers; each first read by
--      someone other than the author adds one to stories.read_count) and
--      story_progress (resume where you left off). Users read their own rows;
--      the server writes them.
--   5. Carry-over: every existing series becomes a story (one per author and
--      series slug), its posts become chapters in series order, and its
--      followers follow the story. Series created after this migration are
--      quick threads (post_type 'thread') and are never carried over, so
--      running it again changes nothing.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. stories
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.stories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    blurb text,
    cover_url text,
    status text DEFAULT 'ongoing'::text NOT NULL,
    is_nsfw boolean DEFAULT false NOT NULL,
    content_warning text,
    community_id uuid,
    read_count bigint DEFAULT 0 NOT NULL,
    -- The series slug a story was carried over from (step 5), else null.
    legacy_series_slug text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stories_pkey PRIMARY KEY (id),
    CONSTRAINT stories_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT stories_community_id_fkey
      FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE SET NULL,
    CONSTRAINT stories_title_length
      CHECK (char_length(title) BETWEEN 1 AND 200 AND title = btrim(title)),
    CONSTRAINT stories_blurb_length
      CHECK (blurb IS NULL OR char_length(blurb) BETWEEN 1 AND 300),
    CONSTRAINT stories_status_valid
      CHECK (status = ANY (ARRAY['ongoing'::text, 'complete'::text, 'hiatus'::text])),
    CONSTRAINT stories_content_warning_length
      CHECK (content_warning IS NULL
             OR (char_length(content_warning) BETWEEN 1 AND 60
                 AND content_warning = btrim(content_warning))),
    CONSTRAINT stories_cover_url_length
      CHECK (cover_url IS NULL OR char_length(cover_url) BETWEEN 1 AND 1000),
    CONSTRAINT stories_read_count_positive CHECK (read_count >= 0),
    -- Stories are never anonymous.
    CONSTRAINT stories_not_anonymous
      CHECK (user_id <> '00000000-0000-4000-a000-00000000a404'::uuid),
    CONSTRAINT stories_legacy_series_unique UNIQUE (user_id, legacy_series_slug)
);

CREATE INDEX IF NOT EXISTS idx_stories_user
  ON public.stories USING btree (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_community
  ON public.stories USING btree (community_id) WHERE community_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Chapters: post type, story, position
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS post_type text DEFAULT 'vent'::text NOT NULL,
  ADD COLUMN IF NOT EXISTS story_id uuid,
  ADD COLUMN IF NOT EXISTS chapter_position integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_story_id_fkey') THEN
    -- Deleting a story deletes its chapters.
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_story_id_fkey
      FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5 (first, before the constraints). Carry over series as stories
-- ----------------------------------------------------------------------------

-- Series posts not carried over yet (read inline in both statements below,
-- not from a temp table: Supabase Studio may not keep one between
-- statements). After this migration every series post is a story chapter
-- or a thread ('thread'), so a second run finds none.
--
-- One story per author and series. Title: the newest post's series title.
-- NSFW, content warning and community carry over only when every post
-- shares them (chapters keep their own values either way).
WITH _series_posts AS (
       SELECT f.id, f.user_id, f.series_slug, f.series_title, f.series_position,
              f.created_at, f.updated_at, f.is_nsfw, f.content_warning, f.community_id
         FROM public.fragments f
        WHERE f.series_slug IS NOT NULL
          AND f.post_type = 'vent'
          AND f.story_id IS NULL
          AND f.user_id <> '00000000-0000-4000-a000-00000000a404'::uuid
     )
INSERT INTO public.stories
  (user_id, title, legacy_series_slug, is_nsfw, content_warning, community_id,
   created_at, updated_at)
SELECT p.user_id,
       COALESCE(
         NULLIF(btrim(left(btrim((array_agg(p.series_title ORDER BY p.created_at DESC NULLS LAST))[1]), 200)), ''),
         p.series_slug),
       p.series_slug,
       bool_and(COALESCE(p.is_nsfw, false)),
       CASE WHEN count(DISTINCT p.content_warning) = 1 AND bool_and(p.content_warning IS NOT NULL)
            THEN min(p.content_warning) END,
       CASE WHEN count(DISTINCT p.community_id) = 1 AND bool_and(p.community_id IS NOT NULL)
            THEN (array_agg(p.community_id))[1] END,
       COALESCE(min(p.created_at), now()),
       COALESCE(max(p.updated_at), now())
  FROM _series_posts p
 GROUP BY p.user_id, p.series_slug
ON CONFLICT (user_id, legacy_series_slug) DO NOTHING;

-- The posts become chapters, in series order (part number, then age).
-- updated_at is kept: carrying over isn't an edit.
ALTER TABLE public.fragments DISABLE TRIGGER update_fragments_timestamp;

UPDATE public.fragments f
   SET story_id = s.id,
       post_type = 'story',
       chapter_position = r.pos + COALESCE(
         (SELECT max(c.chapter_position) FROM public.fragments c WHERE c.story_id = s.id), 0),
       series_slug = NULL,
       series_title = NULL,
       series_position = NULL
  FROM (
    SELECT p.id, p.user_id, p.series_slug,
           row_number() OVER (
             PARTITION BY p.user_id, p.series_slug
             ORDER BY p.series_position NULLS LAST, p.created_at NULLS LAST, p.id
           )::integer AS pos
      FROM (SELECT f.id, f.user_id, f.series_slug, f.series_title, f.series_position,
                f.created_at, f.updated_at, f.is_nsfw, f.content_warning, f.community_id
           FROM public.fragments f
          WHERE f.series_slug IS NOT NULL
            AND f.post_type = 'vent'
            AND f.story_id IS NULL
            AND f.user_id <> '00000000-0000-4000-a000-00000000a404'::uuid) p
  ) r
  JOIN public.stories s
    ON s.user_id = r.user_id AND s.legacy_series_slug = r.series_slug
 WHERE f.id = r.id;

ALTER TABLE public.fragments ENABLE TRIGGER update_fragments_timestamp;

-- Anything left with a series (none expected) is a quick thread.
UPDATE public.fragments
   SET post_type = 'thread'
 WHERE series_slug IS NOT NULL AND post_type = 'vent';

-- ----------------------------------------------------------------------------
-- 2 (continued). Chapter rules
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_post_type_valid') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_post_type_valid
      CHECK (post_type = ANY (ARRAY['vent'::text, 'thread'::text, 'story'::text]));
  END IF;
  -- A chapter has a story and only chapters do; positions are 1, 2, 3...
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_story_chapter') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_story_chapter
      CHECK ((post_type = 'story') = (story_id IS NOT NULL)
             AND (story_id IS NULL) = (chapter_position IS NULL)
             AND (chapter_position IS NULL OR chapter_position > 0));
  END IF;
  -- A thread post has a series (thread) name and only thread posts do.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_thread_series') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_thread_series
      CHECK ((post_type = 'thread') = (series_slug IS NOT NULL));
  END IF;
  -- Stories are never anonymous, so neither are chapters.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_story_not_anonymous') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_story_not_anonymous
      CHECK (NOT is_anonymous OR story_id IS NULL);
  END IF;
  -- Deferrable so reordering can swap positions in one statement.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_story_position_unique') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_story_position_unique
      UNIQUE (story_id, chapter_position) DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
END $$;

-- A chapter belongs to its story's author; a new chapter goes at the end.
CREATE OR REPLACE FUNCTION public.check_story_chapter() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_owner uuid;
BEGIN
  IF NEW.story_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- (The anonymity trigger runs first and has already moved the author.)
  IF NEW.is_anonymous THEN
    RAISE EXCEPTION 'Story chapters can''t be anonymous' USING ERRCODE = '23514';
  END IF;
  SELECT user_id INTO v_owner FROM stories WHERE id = NEW.story_id FOR SHARE;
  IF v_owner IS NULL OR v_owner IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'A chapter must belong to its story''s author'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.chapter_position IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.story_id IS DISTINCT FROM OLD.story_id
         AND NEW.chapter_position IS NOT DISTINCT FROM OLD.chapter_position) THEN
    SELECT COALESCE(max(chapter_position), 0) + 1 INTO NEW.chapter_position
      FROM fragments WHERE story_id = NEW.story_id AND id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_story_chapter() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_story_chapter ON public.fragments;
CREATE TRIGGER trg_fragment_story_chapter
  BEFORE INSERT OR UPDATE OF story_id, user_id, chapter_position, is_anonymous ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.check_story_chapter();

-- Put a story's chapters in this order (every chapter, each once). Server
-- only: the API checks the caller owns the story.
CREATE OR REPLACE FUNCTION public.reorder_story_chapters(p_story_id uuid, p_chapter_ids uuid[])
    RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF p_chapter_ids IS NULL
     OR cardinality(p_chapter_ids) <> (SELECT count(*) FROM fragments WHERE story_id = p_story_id)
     OR cardinality(p_chapter_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_chapter_ids) AS x)
     OR EXISTS (
       SELECT 1 FROM unnest(p_chapter_ids) AS x
        WHERE NOT EXISTS (SELECT 1 FROM fragments f WHERE f.id = x AND f.story_id = p_story_id)
     ) THEN
    RAISE EXCEPTION 'List every chapter of the story exactly once'
      USING ERRCODE = '22023';
  END IF;

  UPDATE fragments f
     SET chapter_position = t.ord
    FROM unnest(p_chapter_ids) WITH ORDINALITY AS t(id, ord)
   WHERE f.id = t.id
     AND f.chapter_position IS DISTINCT FROM t.ord::integer;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_story_chapters(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_story_chapters(uuid, uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- 1 (continued). Who can read a story
-- ----------------------------------------------------------------------------

ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.stories TO anon, authenticated;
GRANT ALL ON TABLE public.stories TO service_role;

-- The chapters subquery runs under the fragments policy, so a story shows
-- once the viewer can see one of its published chapters.
DROP POLICY IF EXISTS "Read stories the viewer is allowed to see" ON public.stories;
CREATE POLICY "Read stories the viewer is allowed to see"
  ON public.stories FOR SELECT
  USING (
    user_id = auth.uid()
    OR (SELECT public.is_site_staff())
    OR (
      (is_nsfw = false OR (SELECT public.viewer_shows_nsfw()))
      AND EXISTS (
        SELECT 1 FROM fragments f
         WHERE f.story_id = stories.id
           AND f.is_draft = false
           AND f.deleted_at IS NULL
           AND (f.published_at IS NULL OR f.published_at <= now())
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. story_follows
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.story_follows (
    user_id uuid NOT NULL,
    story_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT story_follows_pkey PRIMARY KEY (user_id, story_id),
    CONSTRAINT story_follows_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT story_follows_story_id_fkey
      FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_story_follows_story
  ON public.story_follows USING btree (story_id);

ALTER TABLE public.story_follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.story_follows TO authenticated;
GRANT ALL ON TABLE public.story_follows TO service_role;

DROP POLICY IF EXISTS "Users read their own story follows" ON public.story_follows;
CREATE POLICY "Users read their own story follows"
  ON public.story_follows FOR SELECT
  USING (user_id = auth.uid());

-- Only stories they can see, and not their own.
DROP POLICY IF EXISTS "Users follow stories they can see" ON public.story_follows;
CREATE POLICY "Users follow stories they can see"
  ON public.story_follows FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM stories s
       WHERE s.id = story_follows.story_id AND s.user_id <> auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users unfollow stories" ON public.story_follows;
CREATE POLICY "Users unfollow stories"
  ON public.story_follows FOR DELETE
  USING (user_id = auth.uid());

-- Followers of a carried-over series follow its story. Skipped where the
-- author has since started a thread with the same name (those follows are
-- the thread's).
INSERT INTO public.story_follows (user_id, story_id, created_at)
SELECT sf.user_id, s.id, sf.created_at
  FROM public.series_follows sf
  JOIN public.stories s
    ON s.user_id = sf.author_id AND s.legacy_series_slug = sf.series_slug
 WHERE NOT EXISTS (
   SELECT 1 FROM public.fragments t
    WHERE t.user_id = sf.author_id AND t.series_slug = sf.series_slug
 )
ON CONFLICT (user_id, story_id) DO NOTHING;

DELETE FROM public.series_follows sf
 USING public.stories s
 WHERE s.user_id = sf.author_id
   AND s.legacy_series_slug = sf.series_slug
   AND NOT EXISTS (
     SELECT 1 FROM public.fragments t
      WHERE t.user_id = sf.author_id AND t.series_slug = sf.series_slug
   );

-- ----------------------------------------------------------------------------
-- 4. Reading: chapter reads and progress
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.story_chapter_reads (
    user_id uuid NOT NULL,
    fragment_id uuid NOT NULL,
    story_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT story_chapter_reads_pkey PRIMARY KEY (user_id, fragment_id),
    CONSTRAINT story_chapter_reads_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT story_chapter_reads_fragment_id_fkey
      FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE,
    CONSTRAINT story_chapter_reads_story_id_fkey
      FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_story_chapter_reads_story
  ON public.story_chapter_reads USING btree (user_id, story_id);

CREATE TABLE IF NOT EXISTS public.story_progress (
    user_id uuid NOT NULL,
    story_id uuid NOT NULL,
    -- The chapter they were last reading, and how far down it (0 to 1).
    fragment_id uuid,
    position real DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT story_progress_pkey PRIMARY KEY (user_id, story_id),
    CONSTRAINT story_progress_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT story_progress_story_id_fkey
      FOREIGN KEY (story_id) REFERENCES public.stories(id) ON DELETE CASCADE,
    CONSTRAINT story_progress_fragment_id_fkey
      FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE SET NULL,
    CONSTRAINT story_progress_position_range CHECK (position >= 0 AND position <= 1)
);

ALTER TABLE public.story_chapter_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_chapter_reads, public.story_progress FROM PUBLIC, anon, authenticated;
-- Users read their own; the server writes (after checking they can see the
-- chapter).
GRANT SELECT ON TABLE public.story_chapter_reads, public.story_progress TO authenticated;
GRANT ALL ON TABLE public.story_chapter_reads, public.story_progress TO service_role;

DROP POLICY IF EXISTS "Users read their own chapter reads" ON public.story_chapter_reads;
CREATE POLICY "Users read their own chapter reads"
  ON public.story_chapter_reads FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users read their own story progress" ON public.story_progress;
CREATE POLICY "Users read their own story progress"
  ON public.story_progress FOR SELECT
  USING (user_id = auth.uid());

-- The read's story is the chapter's story, whatever the caller sent.
CREATE OR REPLACE FUNCTION public.set_chapter_read_story() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  SELECT story_id INTO NEW.story_id FROM fragments WHERE id = NEW.fragment_id;
  IF NEW.story_id IS NULL THEN
    RAISE EXCEPTION 'Not a story chapter' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- A first read by someone other than the author counts toward the story's
-- total reads. (Reads aren't taken back.)
CREATE OR REPLACE FUNCTION public.count_chapter_read() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  UPDATE stories
     SET read_count = read_count + 1
   WHERE id = NEW.story_id
     AND user_id <> NEW.user_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chapter_read_story() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.count_chapter_read() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_chapter_read_story ON public.story_chapter_reads;
CREATE TRIGGER trg_chapter_read_story
  BEFORE INSERT OR UPDATE ON public.story_chapter_reads
  FOR EACH ROW EXECUTE FUNCTION public.set_chapter_read_story();

DROP TRIGGER IF EXISTS trg_count_chapter_read ON public.story_chapter_reads;
CREATE TRIGGER trg_count_chapter_read
  AFTER INSERT ON public.story_chapter_reads
  FOR EACH ROW EXECUTE FUNCTION public.count_chapter_read();

COMMIT;
