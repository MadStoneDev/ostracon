-- ============================================================================
-- 024_profile_photos_leave_group
--
-- Phase F, prompt 25 (F.25): profile photos, leaving group chats, and who
-- can see your Reacted tab.
--
--   1. Profile photos (ProfilePhotos.dc.html option A).
--      * profile_photos gets alt_text (up to 1000 characters) and photo_key
--        (the R2 key, so a deleted photo's file can go too).
--      * Up to 6 per person, free for everyone (check_photo_limit no longer
--        looks at subscriptions). Counted under a per-person lock, so two
--        uploads at once can't make 7.
--      * Users can no longer insert rows: every photo is added by the
--        server (service role) after the image check (POST /api/me/photos),
--        so nobody can put an unchecked URL on their profile. They can
--        change only their own photos' alt text and order, and delete them.
--      * Who sees them: the owner, staff, and anyone else the profile is
--        visible to: profile_visible_to_viewer(user) is false for a block
--        either way, an account that isn't active (suspended, banned,
--        deactivated), or a private profile ("Make my profile private")
--        the viewer doesn't follow.
--      * reorder_profile_photos(ids): the caller's photos in a new order;
--        the list must be exactly their photos.
--      Reports go to images_moderation (the admin queue), and moderators
--      remove a photo with remove_flagged_image() (migration 004), which
--      already deletes profile_photos rows by URL.
--   2. Reacted tab. On for everyone by default; "Show posts I've reacted
--      to" off (profile_private.settings.show_reacted_posts = false) makes
--      it yours only.
--      * reacted_posts_shown(user): whether that person shows it.
--      * profile_reacted_posts(user, before_at, before_id, limit): someone's
--        Reacted tab, newest reaction first, keyset-paged like
--        my_reacted_posts (020). Empty unless the caller is that person, or
--        the profile is visible to them (as above) and they show it. Only
--        posts the caller may see (fragment_visible_to), never by someone
--        either of them has blocked.
--      Who reacted to one post stays public in the post's people sheet, as
--      before; this governs the list of everything someone reacted to.
--   3. Leaving a group chat.
--      * conversation_participants.status may now be 'left' (with
--        left_at). A member who left reads nothing of the group (its row,
--        messages, reactions, participants) and gets no pushes (pushes go
--        to 'accepted' members only). They can't put themselves back
--        (guard_conversation_participant_update allows only pending ->
--        accepted).
--      * leave_group(conversation): an accepted member of a group leaves.
--        Posts a system message (message_type 'system', content 'left',
--        from them) so the others see "<name> left", and drops their mute.
--      * invite_to_group(conversation, user): an accepted member invites
--        someone. Someone who left becomes 'pending' again (a new invite
--        they accept), whoever invites them; a new person follows the
--        usual rules (message_permission). Returns the invitee's status.
--      * is_conversation_participant() ignores 'left' rows; the
--        conversations read policy no longer lets a creator who left read
--        the group; get_my_group_requests() leaves out people who left; the
--        block guard on messages ignores members who left and the leave
--        notice; the inbox preview reads "<name> left".
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- Who can see a profile's extras (photos, Reacted)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.profile_visible_to_viewer(p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT p_user_id IS NOT NULL AND (
    p_user_id = auth.uid()
    OR (
      EXISTS (
        SELECT 1 FROM profiles p
         WHERE p.id = p_user_id
           AND COALESCE(p.account_status, 'active') = 'active'
      )
      AND NOT EXISTS (
        SELECT 1 FROM blocked_users b
         WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_user_id)
            OR (b.blocker_id = p_user_id AND b.blocked_id = auth.uid())
      )
      AND (
        NOT COALESCE((
          SELECT pp.settings -> 'make_profile_private' = 'true'::jsonb
            FROM profile_private pp
           WHERE pp.user_id = p_user_id
        ), false)
        OR EXISTS (
          SELECT 1 FROM follows f
           WHERE f.follower_id = auth.uid() AND f.following_id = p_user_id
        )
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION public.profile_visible_to_viewer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.profile_visible_to_viewer(uuid) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. Profile photos
-- ----------------------------------------------------------------------------

ALTER TABLE public.profile_photos ADD COLUMN IF NOT EXISTS alt_text text;
ALTER TABLE public.profile_photos ADD COLUMN IF NOT EXISTS photo_key text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'profile_photos_alt_text_length'
       AND conrelid = 'public.profile_photos'::regclass
  ) THEN
    ALTER TABLE public.profile_photos
      ADD CONSTRAINT profile_photos_alt_text_length
      CHECK (alt_text IS NULL OR char_length(alt_text) <= 1000);
  END IF;
END $$;

UPDATE public.profile_photos SET display_order = 0 WHERE display_order IS NULL;
ALTER TABLE public.profile_photos ALTER COLUMN display_order SET DEFAULT 0;
ALTER TABLE public.profile_photos ALTER COLUMN display_order SET NOT NULL;

-- Six for everyone. The lock makes concurrent inserts count one at a time.
CREATE OR REPLACE FUNCTION public.check_photo_limit() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('profile_photos:' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM profile_photos WHERE user_id = NEW.user_id) >= 6 THEN
    RAISE EXCEPTION 'You can have up to 6 photos' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_photo_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_photo_limit ON public.profile_photos;
CREATE TRIGGER enforce_photo_limit
  BEFORE INSERT ON public.profile_photos
  FOR EACH ROW EXECUTE FUNCTION public.check_photo_limit();

DROP POLICY IF EXISTS "Anyone can read profile photos" ON public.profile_photos;
DROP POLICY IF EXISTS "Users can insert own profile photos" ON public.profile_photos;
DROP POLICY IF EXISTS "Read profile photos the viewer may see" ON public.profile_photos;
CREATE POLICY "Read profile photos the viewer may see"
  ON public.profile_photos FOR SELECT
  USING (
    user_id = auth.uid()
    OR (SELECT public.is_site_staff())
    OR public.profile_visible_to_viewer(user_id)
  );

DROP POLICY IF EXISTS "Users can update own profile photos" ON public.profile_photos;
CREATE POLICY "Users can update own profile photos"
  ON public.profile_photos FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- "Users can delete own profile photos" (baseline) stays.

-- Rows come from the server; users change alt text and order only.
REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profile_photos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profile_photos TO anon, authenticated;
GRANT DELETE ON TABLE public.profile_photos TO authenticated;
GRANT UPDATE (alt_text, display_order) ON TABLE public.profile_photos TO authenticated;
GRANT ALL ON TABLE public.profile_photos TO service_role;

-- The caller's photos in this order (0, 1, 2…). Runs as the caller.
CREATE OR REPLACE FUNCTION public.reorder_profile_photos(p_ids uuid[]) RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_mine uuid[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(array_agg(id ORDER BY id), '{}') INTO v_mine
    FROM profile_photos WHERE user_id = auth.uid();
  IF p_ids IS NULL
     OR cardinality(p_ids) <> cardinality(v_mine)
     OR (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(p_ids) x) IS DISTINCT FROM v_mine THEN
    RAISE EXCEPTION 'The order must list each of your photos once' USING ERRCODE = '22023';
  END IF;
  UPDATE profile_photos p
     SET display_order = o.ord - 1
    FROM unnest(p_ids) WITH ORDINALITY AS o(id, ord)
   WHERE p.id = o.id
     AND p.user_id = auth.uid()
     AND p.display_order IS DISTINCT FROM o.ord - 1;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_profile_photos(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_profile_photos(uuid[]) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Reacted tab
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reacted_posts_shown(p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE((
    SELECT pp.settings -> 'show_reacted_posts' IS DISTINCT FROM 'false'::jsonb
      FROM profile_private pp
     WHERE pp.user_id = p_user_id
  ), true);
$$;

REVOKE ALL ON FUNCTION public.reacted_posts_shown(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reacted_posts_shown(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.profile_reacted_posts(
  p_user_id uuid,
  p_before_at timestamp with time zone DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (fragment_id uuid, reaction_key text, reacted_at timestamp with time zone)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT r.fragment_id,
         r.reaction_key,
         COALESCE(r.created_at, '-infinity'::timestamptz) AS reacted_at
    FROM fragment_reactions r
    JOIN fragments f ON f.id = r.fragment_id
   WHERE auth.uid() IS NOT NULL
     AND r.user_id = p_user_id
     AND (
       p_user_id = auth.uid()
       OR (public.profile_visible_to_viewer(p_user_id) AND public.reacted_posts_shown(p_user_id))
     )
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND (f.user_id = auth.uid() OR public.fragment_visible_to(f.id, auth.uid()))
     AND NOT EXISTS (
       SELECT 1 FROM blocked_users b
        WHERE (b.blocker_id = auth.uid() AND b.blocked_id = f.user_id)
           OR (b.blocker_id = f.user_id AND b.blocked_id = auth.uid())
     )
     AND (
       p_before_at IS NULL
       OR (COALESCE(r.created_at, '-infinity'::timestamptz), r.fragment_id)
          < (p_before_at, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
     )
   ORDER BY COALESCE(r.created_at, '-infinity'::timestamptz) DESC, r.fragment_id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.profile_reacted_posts(uuid, timestamp with time zone, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_reacted_posts(uuid, timestamp with time zone, uuid, integer) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS idx_fragment_reactions_user_recent
  ON public.fragment_reactions USING btree (user_id, created_at DESC, fragment_id DESC);

-- ----------------------------------------------------------------------------
-- 3. Leaving a group chat
-- ----------------------------------------------------------------------------

ALTER TABLE public.conversation_participants ADD COLUMN IF NOT EXISTS left_at timestamp with time zone;

ALTER TABLE public.conversation_participants DROP CONSTRAINT IF EXISTS conversation_participants_status_check;
ALTER TABLE public.conversation_participants
  ADD CONSTRAINT conversation_participants_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'accepted'::text, 'left'::text]));

-- Someone who left is no longer a participant.
CREATE OR REPLACE FUNCTION public.is_conversation_participant(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversation_participants
     WHERE conversation_id = p_conversation_id
       AND user_id = auth.uid()
       AND status <> 'left'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_left_conversation(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversation_participants
     WHERE conversation_id = p_conversation_id
       AND user_id = auth.uid()
       AND status = 'left'
  );
$$;

REVOKE ALL ON FUNCTION public.has_left_conversation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_left_conversation(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Participants can read conversations" ON public.conversations;
CREATE POLICY "Participants can read conversations"
  ON public.conversations FOR SELECT
  USING (
    public.is_active_conversation_participant(id)
    OR (initiated_by = auth.uid() AND NOT public.has_left_conversation(id))
  );

-- Invites: people who left aren't listed as members.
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

-- The block guard: members who left don't count, and the leave notice
-- always goes through (only the server writes messages, migration 006).
CREATE OR REPLACE FUNCTION public.check_message_not_blocked() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  blocked_count integer;
BEGIN
  IF NEW.message_type = 'system' THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO blocked_count
  FROM conversation_participants cp
  WHERE cp.conversation_id = NEW.conversation_id
    AND cp.user_id <> NEW.sender_id
    AND cp.status <> 'left'
    AND (
      EXISTS (
        SELECT 1 FROM blocked_users b
        WHERE b.blocker_id = NEW.sender_id AND b.blocked_id = cp.user_id
      )
      OR EXISTS (
        SELECT 1 FROM blocked_users b
        WHERE b.blocker_id = cp.user_id AND b.blocked_id = NEW.sender_id
      )
    );

  IF blocked_count > 0 THEN
    RAISE EXCEPTION 'Message blocked: sender and recipient have a block in effect';
  END IF;

  RETURN NEW;
END;
$$;

-- The inbox preview, with "<name> left" for the leave notice.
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
      else 'Message'
    end
  where id = new.conversation_id;
  return new;
end;
$$;

-- Leave a group you're in. Returns true; errors say why not.
CREATE OR REPLACE FUNCTION public.leave_group(p_conversation_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_me uuid := auth.uid();
  v_is_group boolean;
  v_status text;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(c.is_group, false) INTO v_is_group
    FROM conversations c WHERE c.id = p_conversation_id
   FOR UPDATE;
  SELECT cp.status INTO v_status
    FROM conversation_participants cp
   WHERE cp.conversation_id = p_conversation_id AND cp.user_id = v_me
   FOR UPDATE;

  IF v_is_group IS NULL OR v_status IS NULL OR v_status = 'left' THEN
    RAISE EXCEPTION 'Conversation not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_is_group THEN
    RAISE EXCEPTION 'Only group chats can be left' USING ERRCODE = '22023';
  END IF;
  IF v_status <> 'accepted' THEN
    RAISE EXCEPTION 'Decline the invite instead' USING ERRCODE = '22023';
  END IF;

  -- The notice first, while they're still a member.
  INSERT INTO messages (conversation_id, sender_id, content, message_type)
  VALUES (p_conversation_id, v_me, 'left', 'system');

  UPDATE conversation_participants
     SET status = 'left',
         left_at = now(),
         last_read_at = now()
   WHERE conversation_id = p_conversation_id AND user_id = v_me;

  DELETE FROM muted_conversations
   WHERE conversation_id = p_conversation_id AND user_id = v_me;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.leave_group(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_group(uuid) TO authenticated, service_role;

-- Invite someone into a group you're in. Someone who left comes back as a
-- new pending invite; a new person follows the usual rules. Returns
-- 'pending' or 'accepted' (their status now).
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

  SELECT status INTO v_status
    FROM conversation_participants
   WHERE conversation_id = p_conversation_id AND user_id = p_user_id
   FOR UPDATE;

  IF v_status = 'left' THEN
    UPDATE conversation_participants
       SET status = 'pending', left_at = NULL, joined_at = now(), last_read_at = NULL
     WHERE conversation_id = p_conversation_id AND user_id = p_user_id;
    RETURN 'pending';
  ELSIF v_status IS NOT NULL THEN
    RETURN v_status;
  END IF;

  v_status := CASE WHEN v_perm = 'follows_you' THEN 'accepted' ELSE 'pending' END;
  INSERT INTO conversation_participants (conversation_id, user_id, status)
  VALUES (p_conversation_id, p_user_id, v_status);
  RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_to_group(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_to_group(uuid, uuid) TO authenticated, service_role;

COMMIT;
