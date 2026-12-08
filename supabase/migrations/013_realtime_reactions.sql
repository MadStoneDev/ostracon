-- ============================================================================
-- 013_realtime_reactions
--
-- Phase F (F.10), WEB-CHANGES #11: message reactions in Realtime, so the app
-- (and the web) can show other people's reactions in a chat as they happen.
--
--   1. message_reactions joins the supabase_realtime publication (the
--      baseline publishes fragments, fragment_comments, messages and
--      notifications).
--   2. Who receives them. Realtime checks each subscriber's SELECT policy
--      before sending an INSERT or UPDATE, and the policy (re-stated here as
--      003 left it) lets only accepted members of the message's conversation
--      read a reaction. The anon role loses its table grants (it never had a
--      use for them), so signed-out sockets can't subscribe at all.
--   3. Removals. Postgres can't check a policy against a deleted row, so
--      Realtime sends DELETE events to every signed-in subscriber of the
--      table, with the primary key only (message_id, user_id), never the
--      emojis. REPLICA IDENTITY stays DEFAULT so nothing more is in them.
--      Clients drop DELETEs for messages they haven't loaded (docs/api.md).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- 1. Publication
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
  END IF;
END $$;

-- 2. Members only
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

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

REVOKE ALL ON TABLE public.message_reactions FROM anon;

-- 3. Only the primary key in DELETE events
ALTER TABLE public.message_reactions REPLICA IDENTITY DEFAULT;

COMMIT;
