-- ============================================================================
-- 010_reactions
--
-- Phase D, prompt 4: reaction sets.
--
--   1. Posts show one fixed set of four reactions, chosen from the post
--      (authors never pick), by reaction_set_for(post_type, is_nsfw):
--        after_dark  any NSFW post         hot, into_it, wow, encore
--        story       thread / story        loved_it, gripping, beautiful, more_please
--        vent        everything else       heard, hug, same, strength
--      Must match src/lib/reactions.ts.
--   2. fragment_reactions.reaction_key stores the reaction ('vent.hug');
--      reaction_set is generated from it. One reaction per user, post and
--      set (unique). When a post's set changes (flagged NSFW), the old rows
--      stay; everything shows and counts only the current set. The old
--      uuid `type` column is no longer written (now nullable).
--      Existing likes become the heart of the post's current set (Hug,
--      Loved it, Into it).
--   3. A trigger refuses a reaction outside the post's current set, on a
--      post the user can't see or a draft, and new reactions when the post
--      has reactions off (removing still works).
--   4. set_fragment_reaction(post, key or null): set, switch or remove the
--      caller's reaction (as the caller). fragment_reaction_summaries(ids):
--      counts in the current set and the caller's reaction, per post.
--   5. Notifications: notifications.reaction_key names the reaction
--      ("sal reacted Hug to your post"); a 'reaction' notification needs a
--      current-set reaction and replaces the same person's earlier one on
--      that post. Push category 'reaction' added.
--   6. Discover counts only current-set reactions.
--   7. Comments keep their single like; the like type's emoji is cleared
--      (no emoji anywhere in reactions).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Sets
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reaction_set_for(p_post_type text, p_is_nsfw boolean)
RETURNS text
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT CASE
           WHEN COALESCE(p_is_nsfw, false) THEN 'after_dark'
           WHEN p_post_type IN ('thread', 'story') THEN 'story'
           ELSE 'vent'
         END;
$$;

GRANT EXECUTE ON FUNCTION public.reaction_set_for(text, boolean) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_reaction_key(p_key text)
RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT p_key = ANY (ARRAY[
    'vent.heard', 'vent.hug', 'vent.same', 'vent.strength',
    'story.loved_it', 'story.gripping', 'story.beautiful', 'story.more_please',
    'after_dark.hot', 'after_dark.into_it', 'after_dark.wow', 'after_dark.encore'
  ]);
$$;

GRANT EXECUTE ON FUNCTION public.is_reaction_key(text) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. fragment_reactions.reaction_key
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragment_reactions ADD COLUMN IF NOT EXISTS reaction_key text;
ALTER TABLE public.fragment_reactions ALTER COLUMN type DROP NOT NULL;

-- Carry-over: each existing reaction (the like) becomes the heart of its
-- post's current set. Only rows without a key, so a second run does nothing.
UPDATE public.fragment_reactions r
   SET reaction_key = CASE public.reaction_set_for(f.post_type, f.is_nsfw)
                        WHEN 'after_dark' THEN 'after_dark.into_it'
                        WHEN 'story' THEN 'story.loved_it'
                        ELSE 'vent.hug'
                      END
  FROM public.fragments f
 WHERE f.id = r.fragment_id
   AND r.reaction_key IS NULL;

-- If anyone had more than one reaction type on a post, keep the earliest.
DELETE FROM public.fragment_reactions r
 USING public.fragment_reactions older
 WHERE older.fragment_id = r.fragment_id
   AND older.user_id = r.user_id
   AND split_part(older.reaction_key, '.', 1) = split_part(r.reaction_key, '.', 1)
   AND (COALESCE(older.created_at, '-infinity'), older.id)
     < (COALESCE(r.created_at, '-infinity'), r.id);

ALTER TABLE public.fragment_reactions ALTER COLUMN reaction_key SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragment_reactions_reaction_key_valid') THEN
    ALTER TABLE public.fragment_reactions
      ADD CONSTRAINT fragment_reactions_reaction_key_valid
      CHECK (public.is_reaction_key(reaction_key));
  END IF;
END $$;

ALTER TABLE public.fragment_reactions
  ADD COLUMN IF NOT EXISTS reaction_set text
  GENERATED ALWAYS AS (split_part(reaction_key, '.', 1)) STORED;

-- One per user, post and set (replaces one per user, post and type).
ALTER TABLE public.fragment_reactions
  DROP CONSTRAINT IF EXISTS fragment_reactions_fragment_id_user_id_type_key;
CREATE UNIQUE INDEX IF NOT EXISTS fragment_reactions_one_per_set
  ON public.fragment_reactions USING btree (fragment_id, user_id, reaction_set);

DROP INDEX IF EXISTS public.idx_fragment_reactions_fragment;
CREATE INDEX IF NOT EXISTS idx_fragment_reactions_fragment_key
  ON public.fragment_reactions USING btree (fragment_id, reaction_set, reaction_key);

-- Switching is an update of your own row (set_fragment_reaction upserts).
DROP POLICY IF EXISTS "Users can update own reactions" ON public.fragment_reactions;
CREATE POLICY "Users can update own reactions"
  ON public.fragment_reactions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Only the post's current set, on a post you can see
-- ----------------------------------------------------------------------------

-- Runs as the writer, so row-level security on fragments decides whether
-- they can see the post (visibility, blocks, NSFW opt-in). The service role
-- sees everything.
CREATE OR REPLACE FUNCTION public.check_fragment_reaction()
RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_post record;
BEGIN
  SELECT f.post_type, f.is_nsfw, f.reactions_open, f.is_draft
    INTO v_post
    FROM fragments f
   WHERE f.id = NEW.fragment_id;
  IF NOT FOUND OR v_post.is_draft THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_reaction_key(NEW.reaction_key)
     OR split_part(NEW.reaction_key, '.', 1)
        <> public.reaction_set_for(v_post.post_type, v_post.is_nsfw) THEN
    RAISE EXCEPTION 'That reaction isn''t available on this post' USING ERRCODE = '22023';
  END IF;
  IF v_post.reactions_open IS FALSE THEN
    RAISE EXCEPTION 'Reactions are turned off on this post' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_fragment_reaction ON public.fragment_reactions;
CREATE TRIGGER trg_check_fragment_reaction
  BEFORE INSERT OR UPDATE OF reaction_key, fragment_id ON public.fragment_reactions
  FOR EACH ROW EXECUTE FUNCTION public.check_fragment_reaction();

-- ----------------------------------------------------------------------------
-- 4. Set / switch / remove, and summaries
-- ----------------------------------------------------------------------------

-- The caller's reaction on a post becomes p_reaction (null: none). Returns
-- the caller's reaction afterwards. Setting the one you already have changes
-- nothing (the app's "tap again to remove" sends null). Runs as the caller.
CREATE OR REPLACE FUNCTION public.set_fragment_reaction(p_fragment_id uuid, p_reaction text)
RETURNS text
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post record;
  v_set text;
  v_current text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT f.post_type, f.is_nsfw, f.is_draft INTO v_post
    FROM fragments f WHERE f.id = p_fragment_id;
  IF NOT FOUND OR v_post.is_draft THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  v_set := public.reaction_set_for(v_post.post_type, v_post.is_nsfw);

  IF p_reaction IS NULL THEN
    DELETE FROM fragment_reactions
     WHERE fragment_id = p_fragment_id AND user_id = v_uid AND reaction_set = v_set;
    RETURN NULL;
  END IF;

  IF NOT public.is_reaction_key(p_reaction) OR split_part(p_reaction, '.', 1) <> v_set THEN
    RAISE EXCEPTION 'That reaction isn''t available on this post' USING ERRCODE = '22023';
  END IF;

  SELECT reaction_key INTO v_current
    FROM fragment_reactions
   WHERE fragment_id = p_fragment_id AND user_id = v_uid AND reaction_set = v_set;
  IF v_current = p_reaction THEN
    RETURN p_reaction;
  END IF;

  -- The trigger checks reactions_open (and the set again).
  INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key)
  VALUES (p_fragment_id, v_uid, p_reaction)
  ON CONFLICT (fragment_id, user_id, reaction_set)
  DO UPDATE SET reaction_key = EXCLUDED.reaction_key, created_at = now();

  RETURN p_reaction;
END;
$$;

REVOKE ALL ON FUNCTION public.set_fragment_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_fragment_reaction(uuid, text) TO authenticated;

-- Per post you can see (up to 200): its current set, the count of each
-- reaction in it (only keys with reactions), and your reaction in it.
CREATE OR REPLACE FUNCTION public.fragment_reaction_summaries(p_fragment_ids uuid[])
RETURNS TABLE (fragment_id uuid, reaction_set text, counts jsonb, viewer_reaction text)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT f.id,
         s.reaction_set,
         COALESCE((
           SELECT jsonb_object_agg(c.reaction_key, c.n)
             FROM (SELECT r.reaction_key, count(*) AS n
                     FROM fragment_reactions r
                    WHERE r.fragment_id = f.id AND r.reaction_set = s.reaction_set
                    GROUP BY r.reaction_key) c
         ), '{}'::jsonb),
         (SELECT r.reaction_key
            FROM fragment_reactions r
           WHERE r.fragment_id = f.id
             AND r.reaction_set = s.reaction_set
             AND r.user_id = auth.uid())
    FROM fragments f
   CROSS JOIN LATERAL (SELECT public.reaction_set_for(f.post_type, f.is_nsfw) AS reaction_set) s
   WHERE f.id = ANY ((p_fragment_ids)[1:200]);
$$;

GRANT EXECUTE ON FUNCTION public.fragment_reaction_summaries(uuid[]) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Notifications and pushes
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS reaction_key text;

ALTER TABLE public.push_outbox DROP CONSTRAINT IF EXISTS push_outbox_category_check;
ALTER TABLE public.push_outbox
  ADD CONSTRAINT push_outbox_category_check CHECK (category = ANY (ARRAY[
    'message'::text, 'message_request'::text, 'reply'::text,
    'follow'::text, 'chapter'::text, 'priority_report'::text, 'reaction'::text
  ]));

-- As in 008, plus: a 'reaction' notification records which reaction (the
-- caller's in the post's current set; none, no notification) and replaces
-- that person's earlier reaction notification on the post.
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
  v_reaction text;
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
    WHEN 'like' THEN
      -- Old clients: any reaction of theirs on the post.
      v_ok := EXISTS (
        SELECT 1 FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
        WHERE r.fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'reaction' THEN
      -- Their reaction in the post's current set; the notification names it.
      SELECT r.reaction_key INTO v_reaction
        FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
       WHERE r.fragment_id = p_fragment_id
         AND r.user_id = v_actor
         AND r.reaction_set = public.reaction_set_for(f.post_type, f.is_nsfw)
         AND (f.user_id = p_user_id OR v_to_anon_author);
      v_ok := v_reaction IS NOT NULL;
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

  -- One reaction notification per person and post: switching replaces it.
  IF p_type = 'reaction' THEN
    DELETE FROM notifications
     WHERE user_id = p_user_id AND actor_id = v_actor
       AND type = 'reaction' AND fragment_id = p_fragment_id;
  END IF;

  INSERT INTO notifications
    (user_id, actor_id, type, fragment_id, comment_id, conversation_id, reaction_key)
  VALUES
    (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id, v_reaction)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 6. Discover counts only current-set reactions (as in 008 otherwise)
-- ----------------------------------------------------------------------------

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
             (SELECT count(*) FROM fragment_reactions r
               WHERE r.fragment_id = f.id
                 AND r.reaction_set = public.reaction_set_for(f.post_type, f.is_nsfw)),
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

-- ----------------------------------------------------------------------------
-- 7. No emoji: the comment like keeps its row, without the emoji
-- ----------------------------------------------------------------------------

UPDATE public.fragment_reaction_types SET emoji = NULL WHERE emoji IS NOT NULL;

COMMIT;
