-- ============================================================================
-- 011_profiles_communities
--
-- Phase E, prompt 3: profiles, followers, Connect and communities.
--
--   1. profiles.display_name: optional, 1-40 characters, trimmed, no control
--      characters. Shown as "Name · @handle". Only the server writes it
--      (after the text moderation check in src/lib/server/display-name.ts);
--      users can't set it directly. Never shown for anonymous posts (the
--      placeholder has none).
--   2. Comment replies, one level: a reply's parent must be a top-level
--      comment on the same post.
--   3. 'reply' notifications go to the author of the comment replied to
--      (the real author of an "Anonymous · author" comment). A reply left
--      anonymously comes from "Anonymous", as comments do.
--   4. fragments.word_count: stored when a post or chapter is saved; the
--      story contents page shows "N min read". Existing chapters are counted
--      here (html_word_count).
--   5. communities.category: venting, stories or small_wins (Connect's
--      filter chips). Set by the community's admins.
--   6. community_reports: "Report this community". Written by the server,
--      read by staff (the admin queue).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Display names
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_display_name_valid;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_display_name_valid CHECK (
    display_name IS NULL
    OR (char_length(display_name) BETWEEN 1 AND 40
        AND display_name = btrim(display_name)
        AND display_name !~ '[[:cntrl:]]')
  );

-- Users can't write display_name themselves: the server checks it with the
-- text moderation first and writes it with the service role.
CREATE OR REPLACE FUNCTION public.guard_profile_display_name() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.display_name IS NOT NULL THEN
      RAISE EXCEPTION 'Display names are set through the app'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.display_name IS DISTINCT FROM OLD.display_name THEN
    RAISE EXCEPTION 'Display names are set through the app'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_display_name() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_guard_display_name ON public.profiles;
CREATE TRIGGER trg_profiles_guard_display_name
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_display_name();

-- ----------------------------------------------------------------------------
-- 2. Comment replies: one level
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_comment_reply() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_fragment uuid;
  v_grandparent uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A comment can''t reply to itself' USING ERRCODE = '23514';
  END IF;

  SELECT c.fragment_id, c.parent_id INTO v_fragment, v_grandparent
    FROM fragment_comments c
   WHERE c.id = NEW.parent_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The comment being replied to doesn''t exist' USING ERRCODE = '23503';
  END IF;
  IF v_fragment <> NEW.fragment_id THEN
    RAISE EXCEPTION 'A reply must be on the same post as its comment' USING ERRCODE = '23514';
  END IF;
  IF v_grandparent IS NOT NULL THEN
    RAISE EXCEPTION 'Replies go one level deep' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_comment_reply() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_comments_reply_depth ON public.fragment_comments;
CREATE TRIGGER trg_fragment_comments_reply_depth
  BEFORE INSERT OR UPDATE OF parent_id ON public.fragment_comments
  FOR EACH ROW EXECUTE FUNCTION public.guard_comment_reply();

-- ----------------------------------------------------------------------------
-- 3. 'reply' notifications
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
    'like'::text, 'reaction'::text, 'comment'::text, 'reply'::text,
    'comment_reaction'::text, 'follow'::text, 'repost'::text, 'message'::text,
    'mention'::text, 'community_invite'::text, 'community_join_approved'::text,
    'community_join_rejected'::text, 'appeal_approved'::text,
    'appeal_rejected'::text, 'age_warning'::text, 'moderation_action'::text
  ]));

-- As in 010, plus 'reply': the caller's reply (p_comment_id) to a comment by
-- p_user_id. Replying to an "Anonymous · author" comment notifies its real
-- author (comment_authors); a reply left anonymously comes from "Anonymous".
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
    ELSIF p_type = 'reply' THEN
      IF p_comment_id IS NULL THEN
        RETURN NULL;
      END IF;
      SELECT ca.user_id INTO p_user_id
        FROM fragment_comments c
        JOIN fragment_comments parent ON parent.id = c.parent_id
        JOIN comment_authors ca ON ca.comment_id = parent.id
       WHERE c.id = p_comment_id AND parent.user_id = v_anon;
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
    WHEN 'reply' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND (c.user_id = v_actor OR v_anon_comment)
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
          AND (parent.user_id = p_user_id OR v_to_anon_author)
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
  IF v_anon_comment AND p_type IN ('comment', 'reply', 'mention') THEN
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
-- 4. Word counts
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments ADD COLUMN IF NOT EXISTS word_count integer;

ALTER TABLE public.fragments DROP CONSTRAINT IF EXISTS fragments_word_count_positive;
ALTER TABLE public.fragments
  ADD CONSTRAINT fragments_word_count_positive CHECK (word_count IS NULL OR word_count >= 0);

-- Words in post HTML: tags and entities become spaces (as wordCount in
-- src/lib/story-rules.ts does when a post is saved).
CREATE OR REPLACE FUNCTION public.html_word_count(p_html text) RETURNS integer
    LANGUAGE sql
    IMMUTABLE
    SET search_path = public
    AS $$
  SELECT CASE WHEN t = '' THEN 0 ELSE array_length(regexp_split_to_array(t, ' '), 1) END
    FROM (
      SELECT btrim(regexp_replace(
               regexp_replace(COALESCE(p_html, ''), '<[^>]*>|&[a-zA-Z#0-9]+;', ' ', 'g'),
               '\s+', ' ', 'g')) AS t
    ) x;
$$;

-- Chapters saved before this migration. updated_at is kept: counting isn't
-- an edit.
ALTER TABLE public.fragments DISABLE TRIGGER update_fragments_timestamp;
UPDATE public.fragments
   SET word_count = public.html_word_count(content)
 WHERE word_count IS NULL
   AND story_id IS NOT NULL;
ALTER TABLE public.fragments ENABLE TRIGGER update_fragments_timestamp;

-- ----------------------------------------------------------------------------
-- 5. Community categories
-- ----------------------------------------------------------------------------

ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS category text;

ALTER TABLE public.communities DROP CONSTRAINT IF EXISTS communities_category_valid;
ALTER TABLE public.communities
  ADD CONSTRAINT communities_category_valid CHECK (
    category IS NULL OR category = ANY (ARRAY['venting'::text, 'stories'::text, 'small_wins'::text])
  );

CREATE INDEX IF NOT EXISTS idx_communities_category
  ON public.communities USING btree (category, member_count DESC) WHERE category IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. Community reports
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.community_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    community_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    reason text NOT NULL,
    details text,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    admin_notes text,
    CONSTRAINT community_reports_pkey PRIMARY KEY (id),
    CONSTRAINT community_reports_community_id_fkey
      FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE,
    CONSTRAINT community_reports_reporter_id_fkey
      FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT community_reports_resolved_by_fkey
      FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT community_reports_reason_length
      CHECK (char_length(reason) BETWEEN 1 AND 300),
    CONSTRAINT community_reports_details_length
      CHECK (details IS NULL OR char_length(details) <= 2000),
    CONSTRAINT community_reports_status_valid
      CHECK (status = ANY (ARRAY['pending'::text, 'resolved'::text, 'dismissed'::text]))
);

-- One open report per person and community.
CREATE UNIQUE INDEX IF NOT EXISTS community_reports_one_open
  ON public.community_reports USING btree (community_id, reporter_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_community_reports_pending
  ON public.community_reports USING btree (created_at) WHERE status = 'pending';

ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;

-- Staff read them; nobody writes them directly (the server uses the
-- service role: src/lib/server/reports.ts).
DROP POLICY IF EXISTS "Staff read community reports" ON public.community_reports;
CREATE POLICY "Staff read community reports"
  ON public.community_reports FOR SELECT
  USING ((SELECT public.is_site_staff()));

REVOKE ALL ON TABLE public.community_reports FROM anon, authenticated;
GRANT SELECT ON TABLE public.community_reports TO authenticated;
GRANT ALL ON TABLE public.community_reports TO service_role;

COMMIT;
