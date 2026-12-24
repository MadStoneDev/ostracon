-- ============================================================================
-- 037_archive_deleted_community_posts
--
-- G.2: when a community is deleted, its published posts (and the chapters of
-- its stories) become visible only to the people who wrote them. Until now
-- they lost their community (ON DELETE SET NULL) and kept their visibility,
-- so a post written for a community turned into a public post without one.
--
--   1. A new fragments.visibility, 'archived': only the writer can read it.
--      Every read, feed, repost, pin and notification check names the
--      visibilities it allows, so none of them lets 'archived' through.
--   2. unschedule_community_posts() (035's BEFORE DELETE trigger on
--      communities, so it covers every way of deleting one) also archives
--      everything published there. Removed posts too: a moderator putting
--      one back must not make it public. Drafts stay drafts; scheduled posts
--      go back to drafts, as in 035.
--   3. An archived post stays archived: it can't be given another
--      visibility or go back to being a draft (and be posted again).
--   4. The read policies on fragments and stories, and
--      viewer_can_see_fragment(): site staff don't browse archived posts
--      either (a reported one is still in /admin, which reads as the
--      server). A story shows to others only while it has a chapter that
--      isn't archived.
--
-- Posts of communities deleted before this can't be told apart from posts
-- that never had one, so they stay as they are.
--
-- Runs after 036 and BEFORE the G.2 site is deployed (the live site works
-- with it: it only shows no "Archived" label yet). If 033 or 035 is ever run
-- again, run this again after it. One transaction; safe to run more than
-- once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. The visibility
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments DROP CONSTRAINT IF EXISTS fragments_visibility_valid;
ALTER TABLE public.fragments ADD CONSTRAINT fragments_visibility_valid
  CHECK (visibility = ANY (ARRAY['public'::text, 'followers'::text, 'mutuals'::text, 'ghost'::text, 'archived'::text]));

-- As in 007, with 'archived': an anonymous post can be archived too.
ALTER TABLE public.fragments DROP CONSTRAINT IF EXISTS fragments_anonymous_rules;
ALTER TABLE public.fragments ADD CONSTRAINT fragments_anonymous_rules
  CHECK (NOT is_anonymous
         OR (series_slug IS NULL AND visibility = ANY (ARRAY['public'::text, 'ghost'::text, 'archived'::text])));

COMMENT ON COLUMN public.fragments.visibility IS
  'public, followers, mutuals, ghost (link only), or archived: its community was deleted, only the writer can see it (037).';

-- ----------------------------------------------------------------------------
-- 2. Deleting a community
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.unschedule_community_posts() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  -- Hold every post there first (drafts too), so one being published or
  -- released right now is either finished, and archived below, or waits
  -- until the community is gone.
  PERFORM 1 FROM fragments
    WHERE community_id = OLD.id OR story_id IN (SELECT s.id FROM stories s WHERE s.community_id = OLD.id)
    ORDER BY id
      FOR UPDATE;

  WITH moved AS (
    UPDATE fragments SET scheduled_for = NULL
     WHERE scheduled_for IS NOT NULL
       AND (community_id = OLD.id OR story_id IN (SELECT s.id FROM stories s WHERE s.community_id = OLD.id))
    RETURNING id, user_id, deleted_at
  )
  INSERT INTO notifications (user_id, type, fragment_id)
  SELECT user_id, 'scheduled_community_deleted', id FROM moved WHERE deleted_at IS NULL;

  UPDATE fragments SET visibility = 'archived'
   WHERE is_draft IS NOT TRUE
     AND visibility IS DISTINCT FROM 'archived'
     AND (community_id = OLD.id OR story_id IN (SELECT s.id FROM stories s WHERE s.community_id = OLD.id));
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.unschedule_community_posts() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Archived stays archived
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.keep_fragment_archived() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NEW.visibility IS DISTINCT FROM 'archived' OR NEW.is_draft IS TRUE THEN
    RAISE EXCEPTION 'An archived post can''t be shown again' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_fragment_archived() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragments_keep_archived ON public.fragments;
CREATE TRIGGER trg_fragments_keep_archived
  BEFORE UPDATE ON public.fragments
  FOR EACH ROW WHEN (OLD.visibility = 'archived')
  EXECUTE FUNCTION public.keep_fragment_archived();

-- ----------------------------------------------------------------------------
-- 4. Who can read it
-- ----------------------------------------------------------------------------
-- As in 033, except that staff's clause leaves archived posts out, and an
-- archived chapter doesn't make its story readable.

DROP POLICY IF EXISTS "Read fragments the viewer is allowed to see" ON public.fragments;
CREATE POLICY "Read fragments the viewer is allowed to see"
  ON public.fragments FOR SELECT
  USING (
    user_id = auth.uid()
    OR id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
    OR (is_draft = false AND visibility IS DISTINCT FROM 'archived' AND (SELECT public.is_site_staff()))
    OR (
      is_draft = false
      AND deleted_at IS NULL
      AND (COALESCE(is_nsfw, false) = false OR (SELECT public.viewer_shows_nsfw()))
      AND (
        visibility IN ('public', 'ghost')
        OR (visibility = 'followers'
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id))
        OR (visibility = 'mutuals'
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id)
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = fragments.user_id AND f.following_id = auth.uid()))
      )
    )
  );

DROP POLICY IF EXISTS "Read stories the viewer is allowed to see" ON public.stories;
CREATE POLICY "Read stories the viewer is allowed to see"
  ON public.stories FOR SELECT
  USING (
    user_id = auth.uid()
    OR (SELECT public.is_site_staff())
    OR (
      (is_nsfw = false OR (SELECT public.viewer_shows_nsfw()))
      AND EXISTS (SELECT 1 FROM fragments f
                   WHERE f.story_id = stories.id AND f.is_draft = false AND f.deleted_at IS NULL
                     AND f.visibility IS DISTINCT FROM 'archived')
    )
  );

CREATE OR REPLACE FUNCTION public.viewer_can_see_fragment(p_fragment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM fragments f
     WHERE f.id = p_fragment_id
       AND (
         f.user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM fragment_authors fa WHERE fa.fragment_id = f.id AND fa.user_id = auth.uid())
         OR (f.is_draft = false AND f.visibility IS DISTINCT FROM 'archived' AND public.is_site_staff())
         OR (
           f.is_draft = false
           AND f.deleted_at IS NULL
           AND (COALESCE(f.is_nsfw, false) = false OR public.viewer_shows_nsfw())
           AND (
             f.visibility IN ('public', 'ghost')
             OR (f.visibility IN ('followers', 'mutuals')
                 AND EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = auth.uid() AND x.following_id = f.user_id)
                 AND (f.visibility = 'followers'
                      OR EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = f.user_id AND x.following_id = auth.uid())))
           )
         )
       )
  );
$function$;

COMMIT;
