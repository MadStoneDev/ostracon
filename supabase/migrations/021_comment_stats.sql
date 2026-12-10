-- ============================================================================
-- 021_comment_stats
--
-- Phase F, prompt 20 (F.20): speed.
--
--   fragment_comment_stats(ids): for each post, its comment count and
--   whether the caller commented on it (as themselves, or anonymously on
--   their own anonymous post: comment_authors). Feeds, profiles and the
--   post screen used to download every comment row of every post on the
--   page just to count them; this returns one row per post. Runs as the
--   caller, so row-level security decides which comments count, and only
--   posts the caller can see are counted at all.
--   Deleted comments don't count. At most 200 ids at a time. Visibility
--   is checked once per post and the caller's anonymous comments looked up
--   once (comment_authors by user), so it costs about the same in the
--   database as reading the rows did, and sends one row per post.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fragment_comment_stats(p_fragment_ids uuid[])
RETURNS TABLE (fragment_id uuid, comment_count integer, viewer_commented boolean)
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = public
    AS $$
  -- Visibility is checked once per post (fragments' row-level security),
  -- and the caller's anonymous comments are looked up once, not per row.
  WITH visible AS (
    SELECT f.id FROM fragments f WHERE f.id = ANY (p_fragment_ids[1:200])
  ),
  me AS (
    SELECT auth.uid() AS id
  ),
  mine AS (
    SELECT ca.comment_id FROM comment_authors ca, me WHERE ca.user_id = me.id
  )
  SELECT c.fragment_id,
         count(*)::integer AS comment_count,
         COALESCE(bool_or(c.user_id = me.id OR c.id IN (SELECT comment_id FROM mine)), false) AS viewer_commented
    FROM fragment_comments c
    JOIN visible v ON v.id = c.fragment_id
   CROSS JOIN me
   WHERE c.deleted_at IS NULL
   GROUP BY c.fragment_id;
$$;

REVOKE ALL ON FUNCTION public.fragment_comment_stats(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_comment_stats(uuid[]) TO authenticated, service_role;

COMMIT;
