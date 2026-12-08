-- ============================================================================
-- 017_message_reaction_removals
--
-- Phase E (E.7). Removed message reactions no longer go to every signed-in
-- Realtime subscriber.
--
-- Until now, removing your last reaction on a message deleted the row.
-- Postgres can't check a read policy against a deleted row, so Realtime sent
-- that DELETE (message_id, user_id) to every signed-in subscriber of
-- message_reactions (migration 013). Now:
--
--   1. message_reactions.removed_at: a removed reaction is a row with no
--      reactions (emojis '[]') and removed_at set. Removing is an UPDATE, and
--      Realtime checks the members-only read policy before sending an UPDATE,
--      so only accepted members of the conversation hear about it. Adding a
--      reaction again clears removed_at on the same row.
--   2. A trigger keeps removed_at and emojis in step, whichever the client
--      writes: an empty list sets removed_at; setting removed_at empties the
--      list; any reaction clears it. Existing empty rows are marked removed.
--   3. Clients can't delete rows any more. A DELETE from a signed-in client
--      (older app versions still send one) becomes a removal instead, so it
--      never reaches Realtime as a DELETE.
--   4. Rows still deleted by cascade (a message or account removed for good)
--      carry only a new random id in their DELETE event (REPLICA IDENTITY
--      USING INDEX on message_reactions.id), not the message or the person.
--   5. Removing your own reaction works without can_react_to_message() (as
--      DELETE did), so you can still take it back after leaving.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- 1. removed_at, and an opaque id for the replica identity
ALTER TABLE public.message_reactions ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE public.message_reactions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
UPDATE public.message_reactions SET id = gen_random_uuid() WHERE id IS NULL;
ALTER TABLE public.message_reactions ALTER COLUMN id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS message_reactions_id_key ON public.message_reactions (id);

-- 2. Keep removed_at and emojis in step
CREATE OR REPLACE FUNCTION public.message_reactions_track_removal()
RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  -- Setting removed_at is a removal: no reactions left.
  IF TG_OP = 'UPDATE' AND NEW.removed_at IS NOT NULL AND OLD.removed_at IS NULL THEN
    NEW.emojis := '[]'::jsonb;
  END IF;

  IF NEW.emojis IS NULL
     OR jsonb_typeof(NEW.emojis) <> 'array'
     OR jsonb_array_length(NEW.emojis) = 0 THEN
    NEW.emojis := '[]'::jsonb;
    -- Removed: keep the first time it was removed.
    NEW.removed_at := COALESCE(
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.removed_at END,
      NEW.removed_at,
      now()
    );
  ELSE
    NEW.removed_at := NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS message_reactions_track_removal ON public.message_reactions;
CREATE TRIGGER message_reactions_track_removal
  BEFORE INSERT OR UPDATE ON public.message_reactions
  FOR EACH ROW EXECUTE FUNCTION public.message_reactions_track_removal();

-- Rows already empty count as removed (the trigger sets removed_at).
UPDATE public.message_reactions
   SET emojis = '[]'::jsonb
 WHERE removed_at IS NULL
   AND (emojis IS NULL OR jsonb_typeof(emojis) <> 'array' OR jsonb_array_length(emojis) = 0);

-- 3. A client's DELETE becomes a removal
--
-- Only a direct DELETE by a signed-in user (trigger depth 1, role
-- authenticated) is turned into an UPDATE; deletes cascading from messages
-- or profiles, and service-role deletes, go ahead as before.
CREATE OR REPLACE FUNCTION public.message_reactions_soft_delete()
RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF pg_trigger_depth() = 1
     AND current_setting('role', true) = 'authenticated'
     AND OLD.user_id = auth.uid() THEN
    UPDATE public.message_reactions
       SET emojis = '[]'::jsonb
     WHERE message_id = OLD.message_id
       AND user_id = OLD.user_id
       AND removed_at IS NULL;
    RETURN NULL;
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.message_reactions_soft_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_reactions_track_removal() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS message_reactions_soft_delete ON public.message_reactions;
CREATE TRIGGER message_reactions_soft_delete
  BEFORE DELETE ON public.message_reactions
  FOR EACH ROW EXECUTE FUNCTION public.message_reactions_soft_delete();

-- 4. DELETE events carry the opaque id only
ALTER TABLE public.message_reactions REPLICA IDENTITY USING INDEX message_reactions_id_key;

-- 5. Removing your own reaction doesn't need can_react_to_message()
DROP POLICY IF EXISTS "Users can update own message reactions" ON public.message_reactions;
CREATE POLICY "Users can update own message reactions"
  ON public.message_reactions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (removed_at IS NOT NULL OR public.can_react_to_message(message_id))
  );

COMMIT;
