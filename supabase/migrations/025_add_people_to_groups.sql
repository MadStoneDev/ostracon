-- ============================================================================
-- 025_add_people_to_groups
--
-- Phase F, prompt 26 (F.26): "Add people" in a group chat. Runs after 024.
--
--   * conversation_participants.invited_by: who invited a member through
--     invite_to_group (null for the people a group started with). Members
--     can't change it (guard_conversation_participant_update), nor left_at.
--   * invite_to_group(conversation, user) now always makes an invite the
--     person accepts, even when they follow the inviter (024 added
--     followers straight away). The usual rules still apply first
--     (message_permission: blocks, "nobody", "people I follow"). Anyone
--     accepted in the group can invite. Inviting someone already invited
--     or already in the group returns their status and changes nothing.
--   * A group holds at most 50 people: everyone in it or invited to it
--     (not those who left). invite_to_group says "This group is full"; the
--     insert guard is the backstop for groups started with too many.
--   * When someone invited this way accepts, the group gets a system
--     message from them, content 'added:<inviter id>', which the website
--     and the app show as "<inviter> added <name>" (and the inbox preview
--     says the same).
--   * get_my_group_requests() names the person who invited you (invited_by)
--     in its initiated_by column, falling back to whoever started the group.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- Members change only their status (pending -> accepted) and last_read_at.
-- ----------------------------------------------------------------------------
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
     OR NEW.joined_at IS DISTINCT FROM OLD.joined_at
     OR NEW.invited_by IS DISTINCT FROM OLD.invited_by
     OR NEW.left_at IS DISTINCT FROM OLD.left_at THEN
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

-- ----------------------------------------------------------------------------
-- 1:1s hold 2 people (002); groups hold 50 (members and invites, not those
-- who left).
-- ----------------------------------------------------------------------------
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
  ELSE
    SELECT count(*) INTO v_count
      FROM conversation_participants
     WHERE conversation_id = NEW.conversation_id
       AND user_id <> NEW.user_id
       AND status <> 'left';
    IF v_count >= 50 THEN
      RAISE EXCEPTION 'This group is full: a group holds up to 50 people'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_conversation_participant_limit() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Invite someone into a group you're in: always an invite they accept.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invite_to_group(p_conversation_id uuid, p_user_id uuid) RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_me uuid := auth.uid();
  v_is_group boolean;
  v_perm text;
  v_status text;
  v_count integer;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(c.is_group, false) INTO v_is_group
    FROM conversations c WHERE c.id = p_conversation_id
   FOR UPDATE;
  IF v_is_group IS NULL OR NOT EXISTS (
    SELECT 1 FROM conversation_participants
     WHERE conversation_id = p_conversation_id AND user_id = v_me AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_is_group THEN
    RAISE EXCEPTION 'Only group chats take invites' USING ERRCODE = '22023';
  END IF;

  IF p_user_id = v_me THEN
    RAISE EXCEPTION 'You''re already in this group' USING ERRCODE = '22023';
  END IF;

  SELECT status INTO v_status
    FROM conversation_participants
   WHERE conversation_id = p_conversation_id AND user_id = p_user_id
   FOR UPDATE;

  -- Already invited or in it: nothing changes.
  IF v_status IN ('pending', 'accepted') THEN
    RETURN v_status;
  END IF;

  v_perm := public.message_permission(p_user_id);
  IF v_perm = 'self' THEN
    RAISE EXCEPTION 'You''re already in this group' USING ERRCODE = '22023';
  ELSIF v_perm = 'blocked' THEN
    RAISE EXCEPTION 'Message blocked: a block is in effect with this user' USING ERRCODE = '42501';
  ELSIF v_perm = 'none' THEN
    RAISE EXCEPTION 'This user isn''t accepting messages' USING ERRCODE = '42501';
  ELSIF v_perm = 'followers_only' THEN
    RAISE EXCEPTION 'This user only accepts messages from people they follow' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_count
    FROM conversation_participants
   WHERE conversation_id = p_conversation_id
     AND status <> 'left';
  IF v_count >= 50 THEN
    RAISE EXCEPTION 'This group is full: a group holds up to 50 people' USING ERRCODE = '22023';
  END IF;

  IF v_status = 'left' THEN
    UPDATE conversation_participants
       SET status = 'pending', left_at = NULL, joined_at = now(), last_read_at = NULL, invited_by = v_me
     WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
  ELSE
    INSERT INTO conversation_participants (conversation_id, user_id, status, invited_by)
    VALUES (p_conversation_id, p_user_id, 'pending', v_me);
  END IF;
  RETURN 'pending';
END;
$$;

REVOKE ALL ON FUNCTION public.invite_to_group(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_to_group(uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- "<inviter> added <name>" once an invite from invite_to_group is accepted.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_group_added_notice() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted' AND NEW.invited_by IS NOT NULL
     AND EXISTS (SELECT 1 FROM conversations c WHERE c.id = NEW.conversation_id AND COALESCE(c.is_group, false)) THEN
    INSERT INTO messages (conversation_id, sender_id, content, message_type)
    VALUES (NEW.conversation_id, NEW.user_id, 'added:' || NEW.invited_by::text, 'system');
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.post_group_added_notice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_conversation_participants_added_notice ON public.conversation_participants;
CREATE TRIGGER trg_conversation_participants_added_notice
  AFTER UPDATE OF status ON public.conversation_participants
  FOR EACH ROW EXECUTE FUNCTION public.post_group_added_notice();

-- The inbox preview: "<name> left" (024) and "<inviter> added <name>".
CREATE OR REPLACE FUNCTION public.update_conversation_on_message() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
begin
  update conversations
  set
    last_message_at = new.created_at,
    last_message_preview = case
      when new.message_type = 'text' then left(new.content, 100)
      when new.message_type = 'image' then '📷 Image'
      when new.message_type = 'gif' then 'GIF'
      when new.message_type = 'voice' then '🎤 Voice message'
      when new.message_type = 'file' then '📎 File'
      when new.message_type = 'system' and new.content = 'left' then
        coalesce(
          (select coalesce(nullif(btrim(p.display_name), ''), '@' || p.username)
             from profiles p where p.id = new.sender_id),
          'Someone'
        ) || ' left'
      when new.message_type = 'system' and new.content like 'added:%' then
        coalesce(
          (select coalesce(nullif(btrim(p.display_name), ''), '@' || p.username)
             from profiles p where p.id::text = substr(new.content, 7)),
          'Someone'
        ) || ' added ' || coalesce(
          (select coalesce(nullif(btrim(p.display_name), ''), '@' || p.username)
             from profiles p where p.id = new.sender_id),
          'someone'
        )
      else 'Message'
    end
  where id = new.conversation_id;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Your invites name who invited you.
-- ----------------------------------------------------------------------------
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
         COALESCE(cp.invited_by, c.initiated_by),
         cp.joined_at,
         ARRAY(
           SELECT o.user_id
             FROM conversation_participants o
            WHERE o.conversation_id = c.id
              AND o.user_id <> cp.user_id
              AND o.status <> 'left'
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

COMMIT;
