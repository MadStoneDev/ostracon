-- ============================================================================
-- 003_group_requests
--
-- Run after 002_dm_safety.sql. Paste into Supabase Studio's SQL editor and run
-- once. It runs in one transaction, so a failure applies nothing, and a second
-- run changes nothing. Don't re-run 002 after this: 002 would put back its
-- versions of report_message() and conversation_auto_accepts().
--
-- 1. Group invites are per person. conversation_participants gets a status
--    column ('pending' or 'accepted'). Someone added to a group is 'pending'
--    unless they already follow the group's creator. Until they accept, they
--    can't read the conversation row (title, last message preview), its
--    messages or reactions, and can't send. They see their invites through
--    get_my_group_requests(). Accepting sets their own row to 'accepted';
--    declining removes them from the group. 1:1 chats are unchanged: they keep
--    the conversation-level request (conversations.is_accepted), and their
--    participants are always 'accepted'.
--    Groups no longer use conversations.is_accepted (they are always
--    accepted there), so the 002 rule "groups need 3+ people to skip
--    requests" is replaced by the per-person invite.
--
-- 2. "Allow messages" and blocks are enforced in the database when a user
--    adds someone to any conversation, group or 1:1:
--      * a block either way: refused
--      * allow_messages 'none': refused
--      * allow_messages 'followers' (the default): only if they follow the
--        person adding them
--      * 'everyone': allowed
--    message_permission() returns the same answer to the app.
--
-- 3. Users can only change their own participant row's last_read_at, and its
--    status from 'pending' to 'accepted'. (Before this, a user could change
--    conversation_id on their own row and so move themselves into any
--    conversation whose id they knew.)
--
-- 4. images_moderation: the open "Anyone can report images" INSERT policy let
--    any user write any row (another uploader, status 'approved', fake
--    Sightengine data). Users may now only file a pending report in their own
--    name; automatic flags are written by the server with the service role.
--
-- 5. A conversation's creator can delete it while it has no participants, so
--    createConversation can clean up when adding participants fails. (It was
--    silently left behind before.)
--
-- Existing data: members of existing groups who don't follow the creator and
-- have never sent a message there become pending (the NOTICE says how many);
-- they'll see the group under Requests. Groups that 002 had moved back to
-- requests are set to accepted, since their members now accept one by one.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Per-person status on conversation_participants
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  v_n integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'conversation_participants'
       AND column_name = 'status'
  ) THEN
    ALTER TABLE public.conversation_participants
      ADD COLUMN status text DEFAULT 'accepted' NOT NULL;
    ALTER TABLE public.conversation_participants
      ADD CONSTRAINT conversation_participants_status_check
      CHECK (status = ANY (ARRAY['pending'::text, 'accepted'::text]));

    -- Existing groups: members who never opted in become pending. Only on
    -- the first run, so a second run can't undo anyone's acceptance.
    UPDATE public.conversation_participants cp
       SET status = 'pending'
      FROM public.conversations c
     WHERE c.id = cp.conversation_id
       AND COALESCE(c.is_group, false)
       AND c.initiated_by IS NOT NULL
       AND cp.user_id <> c.initiated_by
       AND NOT EXISTS (
         SELECT 1 FROM public.follows f
          WHERE f.follower_id = cp.user_id AND f.following_id = c.initiated_by
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.messages m
          WHERE m.conversation_id = c.id AND m.sender_id = cp.user_id
       );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '003_group_requests: % existing group member(s) moved to pending invites', v_n;
  ELSE
    RAISE NOTICE '003_group_requests: status column already present, existing members left as they are';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversation_participants_pending
  ON public.conversation_participants USING btree (user_id)
  WHERE status = 'pending';

-- The caller is a participant who has accepted (always true in a 1:1).
CREATE OR REPLACE FUNCTION public.is_active_conversation_participant(p_conversation_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversation_participants
     WHERE conversation_id = p_conversation_id
       AND user_id = auth.uid()
       AND status = 'accepted'
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_conversation_participant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_conversation_participant(uuid) TO anon, authenticated, service_role;

-- Whether the caller may add p_user_id to a conversation, and how:
--   'self'           the caller
--   'blocked'        a block either way
--   'none'           they don't accept messages (or the caller isn't signed in)
--   'follows_you'    they follow the caller: allowed, and a group invite is
--                    accepted straight away
--   'followers_only' they only accept messages from people they follow, and
--                    they don't follow the caller: refused
--   'ok'             they accept messages from everyone: allowed (a group
--                    invite is pending)
-- Any allow_messages value other than 'everyone' or 'none' counts as
-- 'followers', the default.
CREATE OR REPLACE FUNCTION public.message_permission(p_user_id uuid)
RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL OR p_user_id IS NULL THEN 'none'
    WHEN p_user_id = auth.uid() THEN 'self'
    WHEN EXISTS (
      SELECT 1 FROM blocked_users b
       WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_user_id)
          OR (b.blocker_id = p_user_id AND b.blocked_id = auth.uid())
    ) THEN 'blocked'
    WHEN public.get_allow_messages(p_user_id) = 'none' THEN 'none'
    WHEN EXISTS (
      SELECT 1 FROM follows f
       WHERE f.follower_id = p_user_id AND f.following_id = auth.uid()
    ) THEN 'follows_you'
    WHEN public.get_allow_messages(p_user_id) IS DISTINCT FROM 'everyone' THEN 'followers_only'
    ELSE 'ok'
  END;
$$;

REVOKE ALL ON FUNCTION public.message_permission(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.message_permission(uuid) TO authenticated, service_role;

-- BEFORE INSERT on conversation_participants, for user requests. The INSERT
-- policy already limits inserts to the conversation's creator, so auth.uid()
-- is the creator here. Sets the status (callers can't choose it) and refuses
-- people who can't be messaged. The service role and definer functions keep
-- the status they give (default 'accepted'). SECURITY INVOKER, so current_user
-- is the caller's role.
CREATE OR REPLACE FUNCTION public.set_conversation_participant_status()
RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_is_group boolean;
  v_perm text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(c.is_group, false) INTO v_is_group
    FROM conversations c
   WHERE c.id = NEW.conversation_id;
  IF NOT FOUND THEN
    RETURN NEW; -- not the caller's conversation: the INSERT policy refuses it
  END IF;

  v_perm := public.message_permission(NEW.user_id);

  IF v_perm = 'self' THEN
    NEW.status := 'accepted';
    RETURN NEW;
  END IF;

  IF v_perm = 'blocked' THEN
    RAISE EXCEPTION 'Message blocked: a block is in effect with this user'
      USING ERRCODE = '42501';
  END IF;
  IF v_perm = 'none' THEN
    RAISE EXCEPTION 'This user isn''t accepting messages'
      USING ERRCODE = '42501';
  END IF;
  IF v_perm = 'followers_only' THEN
    RAISE EXCEPTION 'This user only accepts messages from people they follow'
      USING ERRCODE = '42501';
  END IF;

  IF v_is_group AND v_perm <> 'follows_you' THEN
    NEW.status := 'pending';
  ELSE
    NEW.status := 'accepted';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_conversation_participants_status ON public.conversation_participants;
CREATE TRIGGER trg_conversation_participants_status
  BEFORE INSERT ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.set_conversation_participant_status();

-- BEFORE UPDATE on conversation_participants, for user requests: the baseline
-- policy lets users update their own row; this limits what they can change.
CREATE OR REPLACE FUNCTION public.guard_conversation_participant_update()
RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
    RAISE EXCEPTION 'Only last_read_at and status can be changed'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'pending' AND NEW.status = 'accepted') THEN
    RAISE EXCEPTION 'A group invite can only be accepted'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_conversation_participants_update_guard ON public.conversation_participants;
CREATE TRIGGER trg_conversation_participants_update_guard
  BEFORE UPDATE ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_participant_update();

-- The caller's pending group invites, without any message content.
-- member_ids lists everyone else in the group (pending members included).
CREATE OR REPLACE FUNCTION public.get_my_group_requests()
RETURNS TABLE (
    conversation_id uuid,
    title text,
    initiated_by uuid,
    invited_at timestamp with time zone,
    member_ids uuid[]
)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT c.id,
         c.title,
         c.initiated_by,
         cp.joined_at,
         ARRAY(
           SELECT o.user_id
             FROM conversation_participants o
            WHERE o.conversation_id = c.id
              AND o.user_id <> cp.user_id
            ORDER BY o.joined_at, o.user_id
         )
    FROM conversation_participants cp
    JOIN conversations c ON c.id = cp.conversation_id
   WHERE cp.user_id = auth.uid()
     AND cp.status = 'pending'
   ORDER BY cp.joined_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_group_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_group_requests() TO authenticated, service_role;

-- Groups are always accepted at the conversation level now; each member's
-- status does the gating. 1:1s keep the 002 rule (accepted when the other
-- person follows the creator).
CREATE OR REPLACE FUNCTION public.conversation_auto_accepts(p_conversation_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE((
    SELECT
      CASE
        WHEN COALESCE(c.is_group, false) THEN true
        ELSE c.initiated_by IS NOT NULL AND EXISTS (
          SELECT 1
            FROM conversation_participants cp
            JOIN follows f
              ON f.follower_id = cp.user_id AND f.following_id = c.initiated_by
           WHERE cp.conversation_id = c.id
             AND cp.user_id <> c.initiated_by
        )
      END
    FROM conversations c
    WHERE c.id = p_conversation_id
  ), false);
$$;

REVOKE ALL ON FUNCTION public.conversation_auto_accepts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conversation_auto_accepts(uuid) TO service_role;

DO $$
DECLARE
  v_n integer;
BEGIN
  UPDATE conversations c
     SET is_accepted = true
   WHERE COALESCE(c.is_group, false)
     AND NOT c.is_accepted;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE '003_group_requests: % group conversation(s) set to accepted (members now accept one by one)', v_n;
END $$;

-- ----------------------------------------------------------------------------
-- Policies: pending members see nothing of the group but their invite
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Participants can read conversations" ON public.conversations;
CREATE POLICY "Participants can read conversations"
  ON public.conversations FOR SELECT
  USING (
    public.is_active_conversation_participant(id)
    OR initiated_by = auth.uid()
  );

DROP POLICY IF EXISTS "Participants can update conversations" ON public.conversations;
CREATE POLICY "Participants can update conversations"
  ON public.conversations FOR UPDATE
  USING (public.is_active_conversation_participant(id));

DROP POLICY IF EXISTS "Participants can read messages" ON public.messages;
CREATE POLICY "Participants can read messages"
  ON public.messages FOR SELECT
  USING (public.is_active_conversation_participant(conversation_id));

DROP POLICY IF EXISTS "Participants can insert messages" ON public.messages;
CREATE POLICY "Participants can insert messages"
  ON public.messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND public.is_active_conversation_participant(conversation_id)
  );

DROP POLICY IF EXISTS "Participants can read message reactions" ON public.message_reactions;
CREATE POLICY "Participants can read message reactions"
  ON public.message_reactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM messages m
       WHERE m.id = message_reactions.message_id
         AND public.is_active_conversation_participant(m.conversation_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Creators can delete a conversation that has no participants yet
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_empty_conversation_of_caller(p_conversation_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
      SELECT 1 FROM conversations
       WHERE id = p_conversation_id AND initiated_by = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1 FROM conversation_participants
       WHERE conversation_id = p_conversation_id
    );
$$;

REVOKE ALL ON FUNCTION public.is_empty_conversation_of_caller(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_empty_conversation_of_caller(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Creators can delete empty conversations" ON public.conversations;
CREATE POLICY "Creators can delete empty conversations"
  ON public.conversations FOR DELETE
  USING (public.is_empty_conversation_of_caller(id));

-- ----------------------------------------------------------------------------
-- report_message and create_notification: accepted members only
-- ----------------------------------------------------------------------------

-- As in 002, except the caller must be an accepted member.
CREATE OR REPLACE FUNCTION public.report_message(
    p_message_id uuid,
    p_reason text,
    p_details text DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_msg record;
  v_id uuid;
  v_details text := NULLIF(btrim(COALESCE(p_details, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR p_reason NOT IN (
    'harassment', 'threat', 'sexual', 'self_harm', 'spam', 'privacy',
    'underage', 'other'
  ) THEN
    RAISE EXCEPTION 'Invalid report reason' USING ERRCODE = '22023';
  END IF;

  IF v_details IS NOT NULL AND char_length(v_details) > 1000 THEN
    RAISE EXCEPTION 'Details must be 1000 characters or less' USING ERRCODE = '22023';
  END IF;

  SELECT m.id, m.conversation_id, m.sender_id, m.content, m.message_type,
         m.media_url, m.created_at
    INTO v_msg
    FROM messages m
   WHERE m.id = p_message_id;

  -- Same error for "no such message" and "not your conversation".
  IF NOT FOUND OR NOT public.is_active_conversation_participant(v_msg.conversation_id) THEN
    RAISE EXCEPTION 'Message not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_msg.sender_id IS NOT DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You cannot report your own message' USING ERRCODE = '42501';
  END IF;

  INSERT INTO message_reports (
    message_id, conversation_id, reporter_id, reported_user_id, source,
    reason, details, message_content, message_type, media_url,
    message_created_at, risk_level
  ) VALUES (
    v_msg.id, v_msg.conversation_id, v_uid, v_msg.sender_id, 'user',
    p_reason, v_details, v_msg.content, v_msg.message_type, v_msg.media_url,
    v_msg.created_at,
    CASE WHEN p_reason IN ('threat', 'self_harm', 'underage') THEN 'high' ELSE 'medium' END
  )
  ON CONFLICT (message_id, reporter_id) WHERE reporter_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'You have already reported this message' USING ERRCODE = '23505';
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.report_message(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_message(uuid, text, text) TO authenticated, service_role;

-- As in the baseline, except a 'message' notification needs both the sender
-- and the recipient to be accepted members.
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
  v_ok boolean := false;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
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
          AND f.user_id = p_user_id
      );
    WHEN 'repost' THEN
      v_ok := EXISTS (
        SELECT 1 FROM reposts r
        JOIN fragments f ON f.id = r.original_fragment_id
        WHERE r.original_fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND f.user_id = p_user_id
      );
    WHEN 'comment' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragments f ON f.id = c.fragment_id
        LEFT JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND c.user_id = v_actor
          AND c.fragment_id = p_fragment_id
          AND (f.user_id = p_user_id OR parent.user_id = p_user_id)
      );
    WHEN 'comment_reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM comment_reactions r
        JOIN fragment_comments c ON c.id = r.comment_id
        WHERE r.comment_id = p_comment_id
          AND r.user_id = v_actor
          AND c.user_id = p_user_id
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
      );
    WHEN 'mention' THEN
      v_ok := EXISTS (SELECT 1 FROM fragments WHERE id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_comments WHERE id = p_comment_id AND user_id = v_actor);
    WHEN 'message' THEN
      v_ok := public.is_active_conversation_participant(p_conversation_id)
          AND EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = p_conversation_id
              AND user_id = p_user_id
              AND status = 'accepted'
          );
    WHEN 'community_join_approved', 'community_join_rejected' THEN
      -- Must be sent while the join request still exists (before it is deleted).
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

  INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id, conversation_id)
  VALUES (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. images_moderation: users file pending reports in their own name only
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can report images" ON public.images_moderation;
DROP POLICY IF EXISTS "Users can report images" ON public.images_moderation;
CREATE POLICY "Users can report images"
  ON public.images_moderation FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND reported_by = auth.uid()
    AND status = 'pending'
    AND risk_level = ANY (ARRAY['low'::text, 'medium'::text])
    AND sightengine_data IS NULL
    AND assigned_to IS NULL
    AND resolved_by IS NULL
    AND resolved_at IS NULL
    AND admin_notes IS NULL
  );

COMMIT;
