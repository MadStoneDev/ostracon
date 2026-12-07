-- ============================================================================
-- 002_dm_safety
--
-- DM safety for a database that already has supabase/baseline/000_baseline.sql
-- and supabase/migrations/001_remove_post_themes.sql applied. Paste into
-- Supabase Studio's SQL editor and run once. It runs in one transaction, so a
-- failure applies nothing, and every statement is guarded so a second run
-- changes nothing.
--
-- Adds:
--   1. message_reports: user reports of a single DM, and auto-flags from the
--      app's text moderation. The message text, type, media URL and sender are
--      copied in when the report is made, so the report survives the message or
--      conversation being deleted (declining a request deletes both). Users
--      report through report_message() only; staff read and resolve.
--   2. Group chats: a conversation marked is_group skips the message-request
--      tray only while it has 3 or more participants. With fewer it follows the
--      1:1 rules: it starts as a request, is auto-accepted only when the
--      recipient follows the initiator, and only a non-initiator accepts it.
--      A group that drops below 3 participants goes back to those rules.
--      Users can no longer change is_group after creating a conversation, and
--      a non-group conversation holds at most 2 participants.
--   3. A database backstop for the app's DM rate limit (30 messages a minute
--      per sender) and a 4000-character limit on message text, so inserts made
--      straight through the API, around the sendMessage server action, are
--      held to the same limits.
--   4. Two fixes found while testing: declining a message request and deleting
--      your own message both did nothing, because conversations had no DELETE
--      policy and messages no UPDATE policy. Recipients can now delete a
--      pending request; senders can soft-delete (only) their own messages.
--
-- Unchanged: the existing messages policies (read and insert for
-- participants, sender_id = caller) and the block trigger
-- (trg_message_block_guard / check_message_not_blocked).
--
-- Existing data: group conversations with fewer than 3 participants that are
-- currently accepted are set back to requests unless the recipient follows the
-- initiator (the NOTICE says how many).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. message_reports
-- ----------------------------------------------------------------------------

-- message_id and conversation_id are plain uuids, not foreign keys: the report
-- has to outlive the message and the conversation.
CREATE TABLE IF NOT EXISTS public.message_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid,
    conversation_id uuid NOT NULL,
    reporter_id uuid,
    reported_user_id uuid,
    source text DEFAULT 'user' NOT NULL,
    reason text NOT NULL,
    details text,
    message_content text,
    message_type text,
    media_url text,
    message_created_at timestamp with time zone,
    risk_level text DEFAULT 'medium' NOT NULL,
    status text DEFAULT 'pending' NOT NULL,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT message_reports_pkey PRIMARY KEY (id),
    CONSTRAINT message_reports_source_check
      CHECK (source = ANY (ARRAY['user'::text, 'auto'::text])),
    CONSTRAINT message_reports_status_check
      CHECK (status = ANY (ARRAY['pending'::text, 'resolved'::text, 'dismissed'::text])),
    CONSTRAINT message_reports_risk_level_check
      CHECK (risk_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text])),
    CONSTRAINT message_reports_details_length_check
      CHECK (details IS NULL OR char_length(details) <= 1000),
    CONSTRAINT message_reports_user_has_reporter_check
      CHECK (source = 'auto' OR reporter_id IS NOT NULL)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'message_reports_reporter_id_fkey') THEN
    ALTER TABLE public.message_reports
      ADD CONSTRAINT message_reports_reporter_id_fkey
      FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'message_reports_reported_user_id_fkey') THEN
    ALTER TABLE public.message_reports
      ADD CONSTRAINT message_reports_reported_user_id_fkey
      FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'message_reports_resolved_by_fkey') THEN
    ALTER TABLE public.message_reports
      ADD CONSTRAINT message_reports_resolved_by_fkey
      FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- One report per message per reporter (auto-flags have no reporter).
CREATE UNIQUE INDEX IF NOT EXISTS message_reports_message_reporter_key
  ON public.message_reports USING btree (message_id, reporter_id)
  WHERE reporter_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_message_reports_pending
  ON public.message_reports USING btree (created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_message_reports_conversation
  ON public.message_reports USING btree (conversation_id);

ALTER TABLE public.message_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff and reporters can read message reports" ON public.message_reports;
CREATE POLICY "Staff and reporters can read message reports"
  ON public.message_reports FOR SELECT
  USING (public.is_site_staff() OR reporter_id = auth.uid());

DROP POLICY IF EXISTS "Staff can update message reports" ON public.message_reports;
CREATE POLICY "Staff can update message reports"
  ON public.message_reports FOR UPDATE
  USING (public.is_site_staff())
  WITH CHECK (public.is_site_staff());

DROP POLICY IF EXISTS "Admins can delete message reports" ON public.message_reports;
CREATE POLICY "Admins can delete message reports"
  ON public.message_reports FOR DELETE
  USING (public.is_site_admin());

-- No INSERT policy and no INSERT grant: users report through report_message(),
-- auto-flags are written by the server with the service role.
REVOKE ALL ON TABLE public.message_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.message_reports TO authenticated;
GRANT ALL ON TABLE public.message_reports TO service_role;

-- Report one message. The caller must be a participant of the message's
-- conversation and not its sender. The message is copied into the report.
-- Raises 23505 if the caller already reported this message.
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
  IF NOT FOUND OR NOT public.is_conversation_participant(v_msg.conversation_id) THEN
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

-- ----------------------------------------------------------------------------
-- 2. Group chats need 3+ participants to skip message requests
-- ----------------------------------------------------------------------------

-- Whether a conversation should be accepted without the recipient accepting:
--   * a group with 3 or more participants, or
--   * otherwise (1:1, or a group of fewer than 3), when a participant other
--     than the initiator follows the initiator.
CREATE OR REPLACE FUNCTION public.conversation_auto_accepts(p_conversation_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE((
    SELECT
      CASE
        WHEN COALESCE(c.is_group, false)
             AND (SELECT count(*) FROM conversation_participants cp
                   WHERE cp.conversation_id = c.id) >= 3
          THEN true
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

-- Replaces the baseline guard (Fix A11). Changes: every conversation a user
-- creates starts as a request, groups included (the participant trigger below
-- accepts it once the rules are met), and is_group cannot change afterwards.
CREATE OR REPLACE FUNCTION public.guard_conversation_acceptance() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_accepted := false;
    RETURN NEW;
  END IF;

  IF NEW.initiated_by IS DISTINCT FROM OLD.initiated_by THEN
    RAISE EXCEPTION 'initiated_by cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF COALESCE(NEW.is_group, false) IS DISTINCT FROM COALESCE(OLD.is_group, false) THEN
    RAISE EXCEPTION 'is_group cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.is_accepted AND NOT OLD.is_accepted THEN
    IF auth.uid() IS NULL
       OR OLD.initiated_by IS NOT DISTINCT FROM auth.uid()
       OR NOT public.is_conversation_participant(OLD.id) THEN
      RAISE EXCEPTION 'Only the recipient can accept a message request'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Replaces the baseline auto-accept (Fix A11), which skipped groups entirely.
-- Runs after participant rows are added; AFTER ROW triggers fire once the
-- whole INSERT statement is done, so the count includes every row added.
CREATE OR REPLACE FUNCTION public.auto_accept_conversation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  UPDATE conversations c
     SET is_accepted = true
   WHERE c.id = NEW.conversation_id
     AND c.is_accepted = false
     AND public.conversation_auto_accepts(c.id);
  RETURN NEW;
END;
$$;

-- A non-group conversation holds at most 2 participants, so a third person
-- (who could then accept the request) can't be added to a 1:1.
CREATE OR REPLACE FUNCTION public.guard_conversation_participant_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_is_group boolean;
  v_count integer;
BEGIN
  -- Lock the conversation so concurrent inserts are counted one at a time.
  SELECT COALESCE(c.is_group, false) INTO v_is_group
    FROM conversations c
   WHERE c.id = NEW.conversation_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW; -- the foreign key reports the missing conversation
  END IF;

  IF NOT v_is_group THEN
    SELECT count(*) INTO v_count
      FROM conversation_participants
     WHERE conversation_id = NEW.conversation_id
       AND user_id <> NEW.user_id;
    IF v_count >= 2 THEN
      RAISE EXCEPTION 'A direct conversation can only have 2 participants'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- When a group drops below 3 participants it goes back to the request rules.
CREATE OR REPLACE FUNCTION public.recheck_group_acceptance() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  UPDATE conversations c
     SET is_accepted = false
   WHERE c.id = OLD.conversation_id
     AND COALESCE(c.is_group, false)
     AND c.is_accepted
     AND NOT public.conversation_auto_accepts(c.id);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_conversation_participant_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recheck_group_acceptance() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_conversation_participants_limit ON public.conversation_participants;
CREATE TRIGGER trg_conversation_participants_limit
  BEFORE INSERT ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_participant_limit();

DROP TRIGGER IF EXISTS trg_conversation_participants_group_recheck ON public.conversation_participants;
CREATE TRIGGER trg_conversation_participants_group_recheck
  AFTER DELETE ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.recheck_group_acceptance();

-- The baseline triggers trg_conversations_acceptance_guard and
-- trg_conversation_participants_auto_accept already call the two replaced
-- functions; they are left as they are.

-- Existing groups with fewer than 3 participants lose the group bypass.
DO $$
DECLARE
  v_n integer;
BEGIN
  UPDATE conversations c
     SET is_accepted = false
   WHERE COALESCE(c.is_group, false)
     AND c.is_accepted
     AND NOT public.conversation_auto_accepts(c.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE '002_dm_safety: % group conversation(s) with fewer than 3 participants moved back to requests', v_n;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Backstops for inserts that bypass the sendMessage server action
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_messages_sender_created
  ON public.messages USING btree (sender_id, created_at DESC);

-- Messages the caller sent in the last 60 seconds, across all conversations
-- (including ones RLS no longer shows them). Only ever counts the caller's own.
CREATE OR REPLACE FUNCTION public.my_recent_message_count() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT count(*)::integer FROM messages m
   WHERE m.sender_id = auth.uid()
     AND m.created_at > now() - interval '60 seconds';
$$;

REVOKE ALL ON FUNCTION public.my_recent_message_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_recent_message_count() TO authenticated, service_role;

-- 30 messages per sender per rolling minute, matching the app's Valkey
-- "message" limiter. Applies to user requests only (anon/authenticated).
-- SECURITY INVOKER so current_user is the caller's role, as in
-- guard_conversation_acceptance.
CREATE OR REPLACE FUNCTION public.check_message_rate_limit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF public.my_recent_message_count() >= 30 THEN
    RAISE EXCEPTION 'Message rate limit exceeded'
      USING ERRCODE = '54000';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_rate_limit ON public.messages;
CREATE TRIGGER trg_message_rate_limit
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.check_message_rate_limit();

-- NOT VALID: existing rows aren't checked, new and updated rows are.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_content_length_check') THEN
    ALTER TABLE public.messages
      ADD CONSTRAINT messages_content_length_check
      CHECK (content IS NULL OR char_length(content) <= 4000) NOT VALID;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Fixes for two DM actions that RLS silently turned into no-ops
-- ----------------------------------------------------------------------------

-- Declining a message request deletes the conversation, but conversations had
-- no DELETE policy, so the request stayed. Only a non-initiator participant
-- can delete, and only while the conversation is still a request.
DROP POLICY IF EXISTS "Recipients can delete pending requests" ON public.conversations;
CREATE POLICY "Recipients can delete pending requests"
  ON public.conversations FOR DELETE
  USING (
    NOT is_accepted
    AND initiated_by IS DISTINCT FROM auth.uid()
    AND public.is_conversation_participant(id)
  );

-- Deleting your own message sets is_deleted, but messages had no UPDATE
-- policy. Senders may now update their own messages, and the guard below
-- limits users to that one change (no editing, no undelete).
DROP POLICY IF EXISTS "Senders can delete own messages" ON public.messages;
CREATE POLICY "Senders can delete own messages"
  ON public.messages FOR UPDATE
  USING (auth.uid() = sender_id)
  WITH CHECK (auth.uid() = sender_id);

CREATE OR REPLACE FUNCTION public.guard_message_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.is_deleted IS DISTINCT FROM true
     OR OLD.is_deleted IS NOT DISTINCT FROM true
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.content IS DISTINCT FROM OLD.content
     OR NEW.message_type IS DISTINCT FROM OLD.message_type
     OR NEW.media_url IS DISTINCT FROM OLD.media_url
     OR NEW.media_type IS DISTINCT FROM OLD.media_type
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Messages can only be deleted, not edited'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_update_guard ON public.messages;
CREATE TRIGGER trg_message_update_guard
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_update();

COMMIT;
