-- ============================================================================
-- 004_terms_acceptance
--
-- Run after 003_group_requests.sql. Paste into Supabase Studio's SQL editor
-- and run once. It runs in one transaction, so a failure applies nothing, and
-- a second run changes nothing.
--
-- 1. Terms acceptance. terms_acceptances records each time a user accepts the
--    Terms of Service and Privacy Policy: the two versions and the time. Users
--    can read their own rows and add one only through accept_terms(), which
--    stamps the time itself (no back-dating). Rows are never updated. The app
--    asks anyone without a row for the current versions to accept them
--    (new users at profile setup, everyone else on their next visit).
--
-- 2. Blocked DMs are logged. blocked_dm_attempts keeps every direct message
--    the DM safety check refused (threats and slurs): sender, conversation,
--    category, time and the text. Only site staff can read it; the app writes
--    it with the service role. get_repeat_blocked_dm_senders() lists senders
--    with 3 or more unreviewed blocks inside any 24 hours, for /admin/reports;
--    review_blocked_dms() marks a sender's blocks reviewed.
--
-- 3. Removing a flagged image. remove_flagged_image() (service role only)
--    clears every reference to an image URL (avatars, covers, profile photos,
--    community images, DM attachments), marks its pending flags 'rejected'
--    and writes a moderation_audit_log row, in one transaction. The app
--    deletes the file from R2 first.
--
-- 4. Message reactions. Users could react to any message whose id they knew
--    (the INSERT policy only checked user_id). Now the message must be in a
--    conversation they're an accepted member of, and not deleted. The UPDATE
--    policy gets the same check, so a reaction can't be moved to another
--    message.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Terms acceptance
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.terms_acceptances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    terms_version text NOT NULL,
    privacy_version text NOT NULL,
    accepted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT terms_acceptances_pkey PRIMARY KEY (id),
    CONSTRAINT terms_acceptances_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT terms_acceptances_once
      UNIQUE (user_id, terms_version, privacy_version),
    CONSTRAINT terms_acceptances_terms_version_check
      CHECK (terms_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    CONSTRAINT terms_acceptances_privacy_version_check
      CHECK (privacy_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);

ALTER TABLE public.terms_acceptances ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.terms_acceptances FROM anon, authenticated;
GRANT SELECT ON TABLE public.terms_acceptances TO authenticated;
GRANT ALL ON TABLE public.terms_acceptances TO service_role;

DROP POLICY IF EXISTS "Users can read own terms acceptances" ON public.terms_acceptances;
CREATE POLICY "Users can read own terms acceptances"
  ON public.terms_acceptances FOR SELECT
  USING (user_id = auth.uid() OR public.is_site_staff());

-- Record that the caller accepts these versions. Returns when they accepted
-- them (the earlier time, if they already had).
CREATE OR REPLACE FUNCTION public.accept_terms(
    p_terms_version text,
    p_privacy_version text
) RETURNS timestamp with time zone
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_at timestamp with time zone;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_terms_version IS NULL OR p_terms_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     OR p_privacy_version IS NULL OR p_privacy_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'Invalid terms version' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_uid) THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO terms_acceptances (user_id, terms_version, privacy_version)
  VALUES (v_uid, p_terms_version, p_privacy_version)
  ON CONFLICT ON CONSTRAINT terms_acceptances_once DO NOTHING
  RETURNING accepted_at INTO v_at;

  IF v_at IS NULL THEN
    SELECT accepted_at INTO v_at
      FROM terms_acceptances
     WHERE user_id = v_uid
       AND terms_version = p_terms_version
       AND privacy_version = p_privacy_version;
  END IF;

  RETURN v_at;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_terms(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_terms(text, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Blocked DM log
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.blocked_dm_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sender_id uuid NOT NULL,
    -- NULL when the sender wasn't an accepted member of the conversation.
    conversation_id uuid,
    category text NOT NULL,
    content text NOT NULL,
    -- The text also had self-harm language (it is in message_reports too).
    self_harm boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_at timestamp with time zone,
    reviewed_by uuid,
    CONSTRAINT blocked_dm_attempts_pkey PRIMARY KEY (id),
    CONSTRAINT blocked_dm_attempts_sender_id_fkey
      FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT blocked_dm_attempts_conversation_id_fkey
      FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE SET NULL,
    CONSTRAINT blocked_dm_attempts_reviewed_by_fkey
      FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT blocked_dm_attempts_category_check
      CHECK (category = ANY (ARRAY['threat'::text, 'slur'::text])),
    CONSTRAINT blocked_dm_attempts_content_length_check
      CHECK (char_length(content) <= 4000)
);

CREATE INDEX IF NOT EXISTS idx_blocked_dm_attempts_open
  ON public.blocked_dm_attempts USING btree (sender_id, created_at)
  WHERE reviewed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_blocked_dm_attempts_created
  ON public.blocked_dm_attempts USING btree (created_at DESC);

ALTER TABLE public.blocked_dm_attempts ENABLE ROW LEVEL SECURITY;

-- Staff read; only the service role writes. No user policies at all.
REVOKE ALL ON TABLE public.blocked_dm_attempts FROM anon, authenticated;
GRANT SELECT ON TABLE public.blocked_dm_attempts TO authenticated;
GRANT ALL ON TABLE public.blocked_dm_attempts TO service_role;

DROP POLICY IF EXISTS "Staff can read blocked DMs" ON public.blocked_dm_attempts;
CREATE POLICY "Staff can read blocked DMs"
  ON public.blocked_dm_attempts FOR SELECT
  USING (public.is_site_staff());

-- Senders with p_threshold or more unreviewed blocked DMs inside any
-- p_window (default: 3 in 24 hours). They stay listed until reviewed, even
-- after the window has passed. attempts lists their unreviewed blocks,
-- newest first. Staff only: SECURITY INVOKER, so RLS hides every row from
-- anyone else.
CREATE OR REPLACE FUNCTION public.get_repeat_blocked_dm_senders(
    p_threshold integer DEFAULT 3,
    p_window interval DEFAULT interval '24 hours'
) RETURNS TABLE (
    sender_id uuid,
    username text,
    open_count integer,
    peak_in_window integer,
    first_at timestamp with time zone,
    last_at timestamp with time zone,
    attempts jsonb
)
    LANGUAGE sql STABLE
    SET search_path = public
    AS $$
  WITH open AS (
    SELECT a.*,
           count(*) OVER (
             PARTITION BY a.sender_id
             ORDER BY a.created_at
             RANGE BETWEEN p_window PRECEDING AND CURRENT ROW
           ) AS in_window
      FROM blocked_dm_attempts a
     WHERE a.reviewed_at IS NULL
  )
  SELECT o.sender_id,
         p.username,
         count(*)::integer,
         max(o.in_window)::integer,
         min(o.created_at),
         max(o.created_at),
         jsonb_agg(
           jsonb_build_object(
             'id', o.id,
             'category', o.category,
             'content', o.content,
             'conversation_id', o.conversation_id,
             'self_harm', o.self_harm,
             'created_at', o.created_at
           ) ORDER BY o.created_at DESC
         )
    FROM open o
    LEFT JOIN profiles p ON p.id = o.sender_id
   GROUP BY o.sender_id, p.username
  HAVING max(o.in_window) >= GREATEST(p_threshold, 1)
   ORDER BY max(o.created_at) DESC;
$$;

REVOKE ALL ON FUNCTION public.get_repeat_blocked_dm_senders(integer, interval) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_repeat_blocked_dm_senders(integer, interval) TO authenticated, service_role;

-- Mark all of a sender's unreviewed blocked DMs as reviewed by the caller.
-- Staff only. Returns how many were marked.
CREATE OR REPLACE FUNCTION public.review_blocked_dms(p_sender_id uuid)
RETURNS integer
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_n integer;
BEGIN
  IF NOT public.is_site_staff() THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  UPDATE blocked_dm_attempts
     SET reviewed_at = now(),
         reviewed_by = auth.uid()
   WHERE sender_id = p_sender_id
     AND reviewed_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.review_blocked_dms(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_blocked_dms(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Removing a flagged image
-- ----------------------------------------------------------------------------

-- Service role only: the app checks staff permission and deletes the file
-- from R2, then calls this with the staff user's id. Clears every reference
-- to the flag's image URL, marks all pending flags for that URL 'rejected',
-- and writes the audit row. Returns what was cleared.
CREATE OR REPLACE FUNCTION public.remove_flagged_image(
    p_actor_id uuid,
    p_flag_id uuid,
    p_note text DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_flag record;
  v_avatars integer;
  v_covers integer;
  v_photos integer;
  v_community_images integer;
  v_messages integer;
  v_flags integer;
  v_result jsonb;
BEGIN
  SELECT id, image_url, uploaded_by, reason, risk_level
    INTO v_flag
    FROM images_moderation
   WHERE id = p_flag_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Image flag % not found', p_flag_id USING ERRCODE = 'P0002';
  END IF;

  UPDATE profiles SET avatar_url = NULL WHERE avatar_url = v_flag.image_url;
  GET DIAGNOSTICS v_avatars = ROW_COUNT;

  UPDATE profiles SET cover_url = NULL WHERE cover_url = v_flag.image_url;
  GET DIAGNOSTICS v_covers = ROW_COUNT;

  DELETE FROM profile_photos WHERE photo_url = v_flag.image_url;
  GET DIAGNOSTICS v_photos = ROW_COUNT;

  UPDATE communities
     SET avatar_url = CASE WHEN avatar_url = v_flag.image_url THEN NULL ELSE avatar_url END,
         cover_url = CASE WHEN cover_url = v_flag.image_url THEN NULL ELSE cover_url END
   WHERE avatar_url = v_flag.image_url OR cover_url = v_flag.image_url;
  GET DIAGNOSTICS v_community_images = ROW_COUNT;

  -- A DM attachment: the message is removed for everyone.
  UPDATE messages
     SET media_url = NULL,
         is_deleted = true
   WHERE media_url = v_flag.image_url;
  GET DIAGNOSTICS v_messages = ROW_COUNT;

  UPDATE images_moderation
     SET status = 'rejected',
         resolved_at = now(),
         resolved_by = p_actor_id,
         admin_notes = COALESCE(NULLIF(btrim(COALESCE(p_note, '')), ''), 'Image removed')
   WHERE image_url = v_flag.image_url
     AND (id = p_flag_id OR status = 'pending');
  GET DIAGNOSTICS v_flags = ROW_COUNT;

  v_result := jsonb_build_object(
    'image_url', v_flag.image_url,
    'uploaded_by', v_flag.uploaded_by,
    'flag_reason', v_flag.reason,
    'risk_level', v_flag.risk_level,
    'avatars_cleared', v_avatars,
    'covers_cleared', v_covers,
    'profile_photos_deleted', v_photos,
    'community_images_cleared', v_community_images,
    'messages_removed', v_messages,
    'flags_closed', v_flags
  );

  INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
  VALUES (p_actor_id, 'image.remove', 'image', p_flag_id::text, p_note, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_flagged_image(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_flagged_image(uuid, uuid, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Message reactions: accepted members only
-- ----------------------------------------------------------------------------

-- The caller may react to this message: it exists, isn't deleted, and is in
-- a conversation the caller is an accepted member of.
CREATE OR REPLACE FUNCTION public.can_react_to_message(p_message_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM messages m
     WHERE m.id = p_message_id
       AND NOT COALESCE(m.is_deleted, false)
       AND public.is_active_conversation_participant(m.conversation_id)
  );
$$;

REVOKE ALL ON FUNCTION public.can_react_to_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_react_to_message(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can insert own message reactions" ON public.message_reactions;
CREATE POLICY "Users can insert own message reactions"
  ON public.message_reactions FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND public.can_react_to_message(message_id)
  );

DROP POLICY IF EXISTS "Users can update own message reactions" ON public.message_reactions;
CREATE POLICY "Users can update own message reactions"
  ON public.message_reactions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND public.can_react_to_message(message_id)
  );

COMMIT;
