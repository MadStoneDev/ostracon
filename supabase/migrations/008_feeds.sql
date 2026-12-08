-- ============================================================================
-- 008_feeds
--
-- Phase D, prompt 2: feeds, and a fix to anonymous posts.
--
--   1. Anonymous authors' own comments. When the author of an anonymous post
--      comments on it, the comment belongs to the "Anonymous" placeholder
--      (like the post, 007), so every read shows "Anonymous · author" and
--      nothing a user can read names them. The real commenter is kept in
--      comment_authors (readable only by that commenter, and the service
--      role, i.e. /admin). A trigger swaps the author on insert; when a post
--      stops being anonymous (or goes back to a draft) its author's comments
--      are given back, and when it becomes anonymous they are taken over.
--      Their comments on other posts are untouched. Notifications that came
--      from those comments come from the placeholder too.
--   2. feed_following(): newest first. Posts by people you follow, in
--      communities you've joined, and your own. Anonymous posts from people
--      you follow never appear (they belong to the placeholder, which nobody
--      follows); anonymous posts in joined communities do.
--   3. feed_discover(): recent public posts ranked lightly by engagement and
--      freshness (discover_score, as src/utils/trending.ts). Excludes people
--      you've muted or blocked and your blocked and muted tags.
--      Both feeds run as the caller (RLS applies: visibility, NSFW opt-in,
--      deleted posts) and page with a keyset cursor, never an offset.
--   4. profile_private.feed_tab: the last feed tab the user picked.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. comment_authors: the real author of each comment an anonymous author
--    left on their own anonymous post
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.comment_authors (
    comment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT comment_authors_pkey PRIMARY KEY (comment_id),
    -- Deferred: the BEFORE INSERT trigger on fragment_comments writes this
    -- row before the comment row exists.
    CONSTRAINT comment_authors_comment_id_fkey
      FOREIGN KEY (comment_id) REFERENCES public.fragment_comments(id)
      ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT comment_authors_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_comment_authors_user
  ON public.comment_authors USING btree (user_id);

ALTER TABLE public.comment_authors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.comment_authors FROM PUBLIC, anon, authenticated;
-- Commenters see their own rows (so the app can show "yours" and let them
-- edit or delete); staff read it with the service role in /admin only. anon
-- needs SELECT only because comment policies look here.
GRANT SELECT ON TABLE public.comment_authors TO anon, authenticated;
GRANT ALL ON TABLE public.comment_authors TO service_role;

DROP POLICY IF EXISTS "Commenters read their own anonymous comments" ON public.comment_authors;
CREATE POLICY "Commenters read their own anonymous comments"
  ON public.comment_authors FOR SELECT
  USING (user_id = auth.uid());

-- A comment by the real author of a live anonymous post, on that post, moves
-- to the placeholder.
CREATE OR REPLACE FUNCTION public.apply_comment_anonymity() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anon constant uuid := public.anonymous_user_id();
BEGIN
  IF NEW.user_id = v_anon THEN
    IF NOT EXISTS (SELECT 1 FROM comment_authors WHERE comment_id = NEW.id) THEN
      RAISE EXCEPTION 'Anonymous comment % has no recorded author', NEW.id
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM fragments f
      JOIN fragment_authors fa ON fa.fragment_id = f.id
     WHERE f.id = NEW.fragment_id
       AND f.user_id = v_anon
       AND fa.user_id = NEW.user_id
  ) THEN
    INSERT INTO comment_authors (comment_id, user_id)
    VALUES (NEW.id, NEW.user_id)
    ON CONFLICT (comment_id) DO UPDATE SET user_id = EXCLUDED.user_id;
    NEW.user_id := v_anon;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_comment_anonymity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_comment_anonymity ON public.fragment_comments;
CREATE TRIGGER trg_comment_anonymity
  BEFORE INSERT OR UPDATE OF user_id, fragment_id ON public.fragment_comments
  FOR EACH ROW EXECUTE FUNCTION public.apply_comment_anonymity();

-- The post's author changed (published anonymously, or back to its author):
-- the author's comments on it follow.
CREATE OR REPLACE FUNCTION public.sync_comment_anonymity() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anon constant uuid := public.anonymous_user_id();
BEGIN
  IF NEW.user_id = v_anon AND OLD.user_id IS DISTINCT FROM v_anon THEN
    -- Now anonymous: take over the author's comments on it.
    INSERT INTO comment_authors (comment_id, user_id)
    SELECT c.id, c.user_id
      FROM fragment_comments c
     WHERE c.fragment_id = NEW.id AND c.user_id = OLD.user_id
    ON CONFLICT (comment_id) DO UPDATE SET user_id = EXCLUDED.user_id;
    UPDATE fragment_comments
       SET user_id = v_anon
     WHERE fragment_id = NEW.id AND user_id = OLD.user_id;
    UPDATE notifications n
       SET actor_id = v_anon
      FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
     WHERE c.fragment_id = NEW.id
       AND n.comment_id = ca.comment_id
       AND n.actor_id = ca.user_id;
  ELSIF OLD.user_id = v_anon AND NEW.user_id IS DISTINCT FROM v_anon THEN
    -- No longer anonymous: give the comments back.
    UPDATE notifications n
       SET actor_id = ca.user_id
      FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
     WHERE c.fragment_id = NEW.id
       AND n.comment_id = ca.comment_id
       AND n.actor_id = v_anon;
    UPDATE fragment_comments c
       SET user_id = ca.user_id
      FROM comment_authors ca
     WHERE ca.comment_id = c.id
       AND c.fragment_id = NEW.id
       AND c.user_id = v_anon;
    DELETE FROM comment_authors ca
     USING fragment_comments c
     WHERE c.id = ca.comment_id AND c.fragment_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_comment_anonymity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_comment_anonymity ON public.fragments;
-- Not "UPDATE OF user_id": the anonymity trigger changes user_id, which an
-- "OF" column list wouldn't see (it only looks at the UPDATE's SET list).
CREATE TRIGGER trg_fragment_comment_anonymity
  AFTER UPDATE ON public.fragments
  FOR EACH ROW
  WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id)
  EXECUTE FUNCTION public.sync_comment_anonymity();

-- Comments authors already left on their own anonymous posts (007 to now).
INSERT INTO public.comment_authors (comment_id, user_id)
SELECT c.id, c.user_id
  FROM public.fragment_comments c
  JOIN public.fragments f ON f.id = c.fragment_id
  JOIN public.fragment_authors fa ON fa.fragment_id = f.id
 WHERE f.user_id = public.anonymous_user_id()
   AND c.user_id = fa.user_id
ON CONFLICT (comment_id) DO NOTHING;

UPDATE public.notifications n
   SET actor_id = public.anonymous_user_id()
  FROM public.comment_authors ca
 WHERE n.comment_id = ca.comment_id
   AND n.actor_id = ca.user_id;

UPDATE public.fragment_comments c
   SET user_id = public.anonymous_user_id()
  FROM public.comment_authors ca
 WHERE ca.comment_id = c.id
   AND c.user_id = ca.user_id;

-- Commenters still see (and can delete) their own anonymous comments.
DROP POLICY IF EXISTS "Anyone can read non-deleted comments" ON public.fragment_comments;
CREATE POLICY "Anyone can read non-deleted comments"
  ON public.fragment_comments FOR SELECT
  USING (
    deleted_at IS NULL
    OR user_id = auth.uid()
    OR id IN (SELECT ca.comment_id FROM comment_authors ca WHERE ca.user_id = auth.uid())
    OR (SELECT public.is_site_staff())
  );

DROP POLICY IF EXISTS "Users can delete own comments" ON public.fragment_comments;
CREATE POLICY "Users can delete own comments"
  ON public.fragment_comments FOR DELETE
  USING (
    auth.uid() = user_id
    OR id IN (SELECT ca.comment_id FROM comment_authors ca WHERE ca.user_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 2. create_notification(): anonymous comments
-- ----------------------------------------------------------------------------

-- As in 007, plus:
--   * a comment (or a mention in one) the caller left as "Anonymous" comes
--     from the placeholder;
--   * a comment_reaction addressed to the placeholder goes to the comment's
--     real author (only when the caller addressed the placeholder, so it
--     can't be used to test who wrote a comment).
CREATE OR REPLACE FUNCTION public.create_notification(
    p_user_id uuid,
    p_type text,
    p_fragment_id uuid DEFAULT NULL,
    p_comment_id uuid DEFAULT NULL,
    p_conversation_id uuid DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_anon constant uuid := public.anonymous_user_id();
  v_to_anon_author boolean := false;
  v_anon_comment boolean := false;
  v_ok boolean := false;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  -- The caller wrote this comment as "Anonymous".
  IF p_comment_id IS NOT NULL THEN
    v_anon_comment := EXISTS (
      SELECT 1 FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
      WHERE ca.comment_id = p_comment_id AND ca.user_id = v_actor AND c.user_id = v_anon
    );
  END IF;

  IF p_user_id = v_anon THEN
    IF p_type = 'comment_reaction' THEN
      IF p_comment_id IS NULL THEN
        RETURN NULL;
      END IF;
      SELECT ca.user_id INTO p_user_id
        FROM comment_authors ca
        JOIN fragment_comments c ON c.id = ca.comment_id
       WHERE ca.comment_id = p_comment_id AND c.user_id = v_anon;
    ELSIF p_fragment_id IS NOT NULL AND p_type IN ('like', 'reaction', 'repost', 'comment') THEN
      SELECT fa.user_id INTO p_user_id
        FROM fragment_authors fa
        JOIN fragments f ON f.id = fa.fragment_id
       WHERE fa.fragment_id = p_fragment_id AND f.user_id = v_anon;
    ELSE
      RETURN NULL;
    END IF;
    IF p_user_id IS NULL THEN
      RETURN NULL;
    END IF;
    v_to_anon_author := true;
  END IF;

  IF p_user_id IS NULL OR p_user_id = v_actor THEN
    RETURN NULL;
  END IF;

  CASE p_type
    WHEN 'follow' THEN
      v_ok := EXISTS (
        SELECT 1 FROM follows
        WHERE follower_id = v_actor AND following_id = p_user_id
      );
    WHEN 'like', 'reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
        WHERE r.fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'repost' THEN
      v_ok := EXISTS (
        SELECT 1 FROM reposts r
        JOIN fragments f ON f.id = r.original_fragment_id
        WHERE r.original_fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'comment' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragments f ON f.id = c.fragment_id
        LEFT JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND (c.user_id = v_actor OR v_anon_comment)
          AND c.fragment_id = p_fragment_id
          AND (f.user_id = p_user_id OR parent.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'comment_reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM comment_reactions r
        JOIN fragment_comments c ON c.id = r.comment_id
        WHERE r.comment_id = p_comment_id
          AND r.user_id = v_actor
          AND (c.user_id = p_user_id OR v_to_anon_author)
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
      );
    WHEN 'mention' THEN
      v_ok := EXISTS (SELECT 1 FROM fragments WHERE id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_authors
                       WHERE fragment_id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_comments WHERE id = p_comment_id AND user_id = v_actor)
           OR v_anon_comment;
      -- Mentioned from an anonymous post: it comes from "Anonymous".
      IF p_comment_id IS NULL AND EXISTS (
        SELECT 1 FROM fragment_authors WHERE fragment_id = p_fragment_id AND user_id = v_actor
      ) THEN
        v_actor := v_anon;
      END IF;
    WHEN 'message' THEN
      v_ok := public.is_active_conversation_participant(p_conversation_id)
          AND EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = p_conversation_id
              AND user_id = p_user_id
              AND status = 'accepted'
          );
    WHEN 'community_join_approved', 'community_join_rejected' THEN
      v_ok := EXISTS (
        SELECT 1 FROM community_join_requests jr
        JOIN community_members m ON m.community_id = jr.community_id
        WHERE jr.user_id = p_user_id
          AND m.user_id = v_actor
          AND m.role IN ('admin', 'moderator')
      );
    WHEN 'age_warning', 'appeal_approved', 'appeal_rejected', 'moderation_action' THEN
      v_ok := public.is_site_staff();
    ELSE
      v_ok := false;
  END CASE;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'Not allowed to create a % notification for this user', p_type
      USING ERRCODE = '42501';
  END IF;

  -- From an anonymous comment: it comes from "Anonymous".
  IF v_anon_comment AND p_type IN ('comment', 'mention') THEN
    v_actor := v_anon;
  END IF;

  INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id, conversation_id)
  VALUES (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Feeds
-- ----------------------------------------------------------------------------

-- The last feed tab the user picked (null: never picked; the app chooses).
ALTER TABLE public.profile_private
  ADD COLUMN IF NOT EXISTS feed_tab text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profile_private_feed_tab_check') THEN
    ALTER TABLE public.profile_private
      ADD CONSTRAINT profile_private_feed_tab_check
      CHECK (feed_tab IS NULL OR feed_tab = ANY (ARRAY['following'::text, 'discover'::text]));
  END IF;
END $$;

-- Discover ranking: engagement over age, as src/utils/trending.ts
-- (discoverScore). The 1 lets a new post with no reactions yet rank by
-- freshness; the +2 hours keeps the newest from swamping everything.
CREATE OR REPLACE FUNCTION public.discover_score(
    p_reactions bigint,
    p_comments bigint,
    p_published_at timestamp with time zone,
    p_as_of timestamp with time zone
) RETURNS double precision
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT (1 + 3 * COALESCE(p_reactions, 0) + 5 * COALESCE(p_comments, 0))::double precision
         / power(
             GREATEST(EXTRACT(EPOCH FROM (p_as_of - p_published_at))::double precision / 3600, 0) + 2,
             1.5);
$$;

GRANT EXECUTE ON FUNCTION public.discover_score(bigint, bigint, timestamp with time zone, timestamp with time zone)
  TO anon, authenticated, service_role;

-- The viewer's filtered tags (settings.content_tag_blocklist, and with
-- p_include_muted also content_tag_mutelist; both hold tag slugs).
CREATE OR REPLACE FUNCTION public.viewer_filtered_tag_ids(p_include_muted boolean)
RETURNS SETOF uuid
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH s AS (
    SELECT settings FROM profile_private WHERE user_id = auth.uid()
  ), slugs AS (
    SELECT jsonb_array_elements_text(s.settings -> 'content_tag_blocklist') AS slug
      FROM s WHERE jsonb_typeof(s.settings -> 'content_tag_blocklist') = 'array'
    UNION
    SELECT jsonb_array_elements_text(s.settings -> 'content_tag_mutelist')
      FROM s WHERE p_include_muted AND jsonb_typeof(s.settings -> 'content_tag_mutelist') = 'array'
  )
  SELECT t.id FROM tags t WHERE t.slug IN (SELECT slug FROM slugs);
$$;

REVOKE ALL ON FUNCTION public.viewer_filtered_tag_ids(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.viewer_filtered_tag_ids(boolean) TO authenticated, service_role;

-- Following: newest first; page with the last row's (published_at, id).
-- Runs as the caller, so RLS hides what they can't see.
CREATE OR REPLACE FUNCTION public.feed_following(
    p_before_published_at timestamp with time zone DEFAULT NULL,
    p_before_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 20
) RETURNS TABLE (id uuid, published_at timestamp with time zone)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT f.id, f.published_at
    FROM fragments f
   WHERE f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.published_at IS NOT NULL
     AND f.published_at <= now()
     AND (
       f.user_id = auth.uid()
       OR f.id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
       OR (
         f.visibility IS DISTINCT FROM 'ghost'
         AND (
           -- Anonymous posts belong to the placeholder, which nobody
           -- follows: a followed author's anonymous posts never match here.
           f.user_id IN (SELECT fo.following_id FROM follows fo WHERE fo.follower_id = auth.uid())
           OR f.community_id IN (
             SELECT m.community_id FROM community_members m
              WHERE m.user_id = auth.uid() AND m.show_in_feed IS NOT FALSE)
         )
       )
     )
     AND NOT EXISTS (SELECT 1 FROM blocked_users b
                      WHERE b.blocker_id = auth.uid() AND b.blocked_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users mu
                      WHERE mu.muter_id = auth.uid() AND mu.muted_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                      WHERE ft.fragment_id = f.id
                        AND ft.tag_id IN (SELECT public.viewer_filtered_tag_ids(false)))
     AND (p_before_published_at IS NULL
          OR (f.published_at, f.id) < (p_before_published_at,
                                       COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   ORDER BY f.published_at DESC, f.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51);
$$;

REVOKE ALL ON FUNCTION public.feed_following(timestamp with time zone, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_following(timestamp with time zone, uuid, integer) TO authenticated;

-- Discover: public posts from the 7 days before p_as_of, by discover_score.
-- p_as_of is fixed for a scroll session (the first page's time, carried in
-- the cursor) so scores don't shift between pages; page with the last row's
-- (score, id). Scores are rounded to 9 decimal places so the cursor carries
-- them exactly (a JSON number / JS double holds 15 significant digits;
-- Supabase's extra_float_digits = 0 would round a raw float8).
CREATE OR REPLACE FUNCTION public.feed_discover(
    p_as_of timestamp with time zone DEFAULT NULL,
    p_after_score numeric DEFAULT NULL,
    p_after_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 20
) RETURNS TABLE (id uuid, published_at timestamp with time zone, score numeric)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH params AS (
    SELECT LEAST(COALESCE(p_as_of, now()), now()) AS as_of
  ), hidden_tags AS (
    SELECT public.viewer_filtered_tag_ids(true) AS tag_id
  ), ranked AS (
    SELECT f.id, f.published_at,
           round(public.discover_score(
             (SELECT count(*) FROM fragment_reactions r WHERE r.fragment_id = f.id),
             (SELECT count(*) FROM fragment_comments c
               WHERE c.fragment_id = f.id AND c.deleted_at IS NULL),
             f.published_at, params.as_of)::numeric, 9) AS score
      FROM fragments f, params
     WHERE f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.visibility = 'public'
       AND f.published_at <= params.as_of
       AND f.published_at > params.as_of - interval '7 days'
       AND NOT EXISTS (SELECT 1 FROM blocked_users b
                        WHERE b.blocker_id = auth.uid() AND b.blocked_id = f.user_id)
       AND NOT EXISTS (SELECT 1 FROM muted_users mu
                        WHERE mu.muter_id = auth.uid() AND mu.muted_id = f.user_id)
       AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                        WHERE ft.fragment_id = f.id
                          AND ft.tag_id IN (SELECT tag_id FROM hidden_tags))
  )
  SELECT ranked.id, ranked.published_at, ranked.score
    FROM ranked
   WHERE p_after_score IS NULL
      OR (ranked.score, ranked.id) < (p_after_score,
                                      COALESCE(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
   ORDER BY ranked.score DESC, ranked.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51);
$$;

REVOKE ALL ON FUNCTION public.feed_discover(timestamp with time zone, numeric, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_discover(timestamp with time zone, numeric, uuid, integer) TO authenticated;

COMMIT;
