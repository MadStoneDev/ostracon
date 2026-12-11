-- ============================================================================
-- 023_first_run_muted_words
--
-- Phase F, prompt 24: first run and muted words.
--
--   1. First run (Welcome.dc.html).
--      * profile_private.welcomed_at: set when the Welcome screen is shown,
--        so it's shown once per account. Accounts that existed before this
--        migration count as welcomed.
--      * welcome_communities(): the most active communities you haven't
--        joined (posts in the last 14 days, then members), never paid ones
--        or ones you're banned from, NSFW only with the opt-in.
--      * welcome_people(): people who posted publicly most in the last 7
--        days, that you don't follow, haven't muted, and with no block
--        either way. Both read as the user, so row-level security applies.
--   2. Muted words (MutedWords.dc.html).
--      * muted_words: a word or phrase, forever or until expires_at. Only
--        its owner can read, add or remove it (row-level security).
--        normalized is the phrase lower-cased with punctuation and spaces
--        squeezed to single spaces; a post matches when its words contain
--        the phrase's words in a row ("spoilers: Severance" matches
--        "SPOILERS - severance!", "election" matches "#election" but not
--        "elections"). At most 200 per person.
--      * fragments_with_muted_words(ids): which of these posts the caller's
--        muted words hide (title, text, content warning, thread title).
--        Never the caller's own posts. Read as the caller.
--      * Notifications: the read policy hides a notification whose comment,
--        or post by someone else, has one of your muted words (unread
--        counts included). Your own posts never count.
--      * muted_word_hit_for(user, post, comment): the same check for the
--        server (pushes), service role only.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. First run
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'profile_private' AND column_name = 'welcomed_at'
  ) THEN
    ALTER TABLE public.profile_private ADD COLUMN welcomed_at timestamp with time zone;
    -- Everyone already here has been through first run in their own way.
    UPDATE public.profile_private SET welcomed_at = now() WHERE welcomed_at IS NULL;
  END IF;
END $$;

-- Communities to suggest: active first, then big. Read as the user.
CREATE OR REPLACE FUNCTION public.welcome_communities(p_limit integer DEFAULT 3)
RETURNS TABLE (id uuid, recent_posts bigint)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT c.id, COUNT(f.id) AS recent_posts
    FROM communities c
    LEFT JOIN fragments f
      ON f.community_id = c.id
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.published_at > now() - interval '14 days'
     AND f.published_at <= now()
   WHERE auth.uid() IS NOT NULL
     AND COALESCE(c.join_type, 'open') <> 'paid'
     AND (COALESCE(c.is_nsfw, false) = false OR public.viewer_shows_nsfw())
     AND NOT EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = auth.uid())
     AND NOT EXISTS (
       SELECT 1 FROM community_bans b
        WHERE b.community_id = c.id AND b.user_id = auth.uid()
          AND (b.expires_at IS NULL OR b.expires_at > now())
     )
   GROUP BY c.id, c.member_count
   ORDER BY COUNT(f.id) DESC, c.member_count DESC NULLS LAST, c.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.welcome_communities(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.welcome_communities(integer) TO authenticated, service_role;

-- People to suggest: who posted publicly most this week. Read as the user.
CREATE OR REPLACE FUNCTION public.welcome_people(p_limit integer DEFAULT 3)
RETURNS TABLE (id uuid, recent_posts bigint)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT f.user_id AS id, COUNT(*) AS recent_posts
    FROM fragments f
    JOIN profiles p ON p.id = f.user_id
   WHERE auth.uid() IS NOT NULL
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.visibility = 'public'
     AND f.published_at > now() - interval '7 days'
     AND f.published_at <= now()
     AND (COALESCE(f.is_nsfw, false) = false OR public.viewer_shows_nsfw())
     AND f.user_id <> auth.uid()
     AND f.user_id <> public.anonymous_user_id()
     AND p.username IS NOT NULL
     AND COALESCE(p.account_status, 'active') = 'active'
     AND NOT EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = auth.uid() AND x.following_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users x WHERE x.muter_id = auth.uid() AND x.muted_id = f.user_id)
     -- Past row-level security: you can't read who blocked you.
     AND NOT public.viewer_blocks_either(f.user_id)
   GROUP BY f.user_id
   ORDER BY COUNT(*) DESC, max(f.published_at) DESC, f.user_id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.welcome_people(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.welcome_people(integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Muted words
-- ----------------------------------------------------------------------------

-- Lower case, tags and HTML entities out, punctuation and spaces squeezed
-- to single spaces. Used for both the phrase and the text it's looked for in.
CREATE OR REPLACE FUNCTION public.muted_text_normalize(p_text text) RETURNS text
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(COALESCE(p_text, '')), '<[^>]*>', ' ', 'g'),
        '&(#[0-9]+|#x[0-9a-f]+|[a-z]+);', ' ', 'g'),
      '[[:space:][:punct:] -¿ -⁯⸀-⹿　-〿]+', ' ', 'g'));
$$;

GRANT EXECUTE ON FUNCTION public.muted_text_normalize(text) TO authenticated, service_role;

-- Does normalized text contain any of these normalized phrases, word for word?
CREATE OR REPLACE FUNCTION public.muted_words_match(p_normalized text, p_words text[]) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_words, ARRAY[]::text[])) w
     WHERE w <> ''
       AND position(' ' || w || ' ' IN ' ' || COALESCE(p_normalized, '') || ' ') > 0
  );
$$;

GRANT EXECUTE ON FUNCTION public.muted_words_match(text, text[]) TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.muted_words (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    phrase text NOT NULL,
    normalized text GENERATED ALWAYS AS (public.muted_text_normalize(phrase)) STORED,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT muted_words_phrase_length CHECK (char_length(btrim(phrase)) BETWEEN 1 AND 100),
    CONSTRAINT muted_words_has_words CHECK (normalized <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS muted_words_user_normalized
  ON public.muted_words USING btree (user_id, normalized);

ALTER TABLE public.muted_words ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own muted words" ON public.muted_words;
CREATE POLICY "Users read own muted words"
  ON public.muted_words FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users add own muted words" ON public.muted_words;
CREATE POLICY "Users add own muted words"
  ON public.muted_words FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users remove own muted words" ON public.muted_words;
CREATE POLICY "Users remove own muted words"
  ON public.muted_words FOR DELETE
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.muted_words FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.muted_words TO authenticated;
GRANT ALL ON TABLE public.muted_words TO service_role;

-- At most 200 per person.
CREATE OR REPLACE FUNCTION public.check_muted_words_limit() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF (SELECT COUNT(*) FROM muted_words WHERE user_id = NEW.user_id) >= 200 THEN
    RAISE EXCEPTION 'You can mute up to 200 words' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_muted_words_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_muted_words_limit ON public.muted_words;
CREATE TRIGGER trg_muted_words_limit
  BEFORE INSERT ON public.muted_words
  FOR EACH ROW EXECUTE FUNCTION public.check_muted_words_limit();

-- The caller's phrases in force now (row-level security: only their own).
CREATE OR REPLACE FUNCTION public.viewer_muted_words() RETURNS text[]
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT array_agg(normalized)
    FROM muted_words
   WHERE user_id = auth.uid()
     AND (expires_at IS NULL OR expires_at > now());
$$;

REVOKE ALL ON FUNCTION public.viewer_muted_words() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.viewer_muted_words() TO authenticated, service_role;

-- Which of these posts the caller's muted words hide. Read as the caller:
-- only posts they can see are looked at. Never their own posts.
CREATE OR REPLACE FUNCTION public.fragments_with_muted_words(p_ids uuid[]) RETURNS SETOF uuid
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH w AS (SELECT public.viewer_muted_words() AS words)
  SELECT f.id
    FROM fragments f, w
   WHERE w.words IS NOT NULL
     AND f.id = ANY (p_ids)
     AND f.user_id IS DISTINCT FROM auth.uid()
     AND NOT EXISTS (SELECT 1 FROM fragment_authors fa WHERE fa.fragment_id = f.id AND fa.user_id = auth.uid())
     AND public.muted_words_match(
           public.muted_text_normalize(concat_ws(' ', f.title, f.content, f.content_warning, f.series_title)),
           w.words);
$$;

REVOKE ALL ON FUNCTION public.fragments_with_muted_words(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragments_with_muted_words(uuid[]) TO authenticated, service_role;

-- Does this user's muted words hide this comment (if given) or post? Looked
-- up past row-level security; the server only (pushes).
CREATE OR REPLACE FUNCTION public.muted_word_hit_for(p_user uuid, p_fragment_id uuid, p_comment_id uuid)
RETURNS boolean
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_words text[];
  v_text text;
  v_author uuid;
BEGIN
  SELECT array_agg(normalized) INTO v_words
    FROM muted_words
   WHERE user_id = p_user AND (expires_at IS NULL OR expires_at > now());
  IF v_words IS NULL THEN
    RETURN false;
  END IF;

  IF p_comment_id IS NOT NULL THEN
    SELECT c.content,
           CASE WHEN c.user_id = public.anonymous_user_id()
                THEN (SELECT ca.user_id FROM comment_authors ca WHERE ca.comment_id = c.id)
                ELSE c.user_id END
      INTO v_text, v_author
      FROM fragment_comments c
     WHERE c.id = p_comment_id;
  ELSIF p_fragment_id IS NOT NULL THEN
    SELECT concat_ws(' ', f.title, f.content, f.content_warning, f.series_title),
           CASE WHEN f.user_id = public.anonymous_user_id()
                THEN (SELECT fa.user_id FROM fragment_authors fa WHERE fa.fragment_id = f.id)
                ELSE f.user_id END
      INTO v_text, v_author
      FROM fragments f
     WHERE f.id = p_fragment_id;
  END IF;

  -- Your own words never hide anything from you.
  IF v_text IS NULL OR v_author IS NOT DISTINCT FROM p_user THEN
    RETURN false;
  END IF;
  RETURN public.muted_words_match(public.muted_text_normalize(v_text), v_words);
END;
$$;

REVOKE ALL ON FUNCTION public.muted_word_hit_for(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.muted_word_hit_for(uuid, uuid, uuid) TO service_role;

-- The caller's own notification, checked against their muted words. Takes
-- the notification's id (not a post id) so nobody can probe posts they
-- can't read.
CREATE OR REPLACE FUNCTION public.notification_hits_muted_word(p_notification_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE((
    SELECT public.muted_word_hit_for(n.user_id, n.fragment_id, n.comment_id)
      FROM notifications n
     WHERE n.id = p_notification_id
       AND n.user_id = auth.uid()
       AND (n.fragment_id IS NOT NULL OR n.comment_id IS NOT NULL)
  ), false);
$$;

REVOKE ALL ON FUNCTION public.notification_hits_muted_word(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notification_hits_muted_word(uuid) TO authenticated, service_role;

-- As in migration 015, plus muted words. viewer_muted_words() runs once per
-- query, so a reader with no muted words pays nothing per row.
DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
CREATE POLICY "Users can read own notifications"
  ON public.notifications FOR SELECT
  USING (
    auth.uid() = user_id
    AND (
      fragment_id IS NULL
      OR NOT (SELECT public.app_hides_nsfw())
      OR NOT public.fragment_is_nsfw(fragment_id)
    )
    AND (
      (SELECT public.viewer_muted_words()) IS NULL
      OR NOT public.notification_hits_muted_word(id)
    )
  );

COMMIT;
