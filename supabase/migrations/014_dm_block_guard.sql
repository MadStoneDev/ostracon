-- Prevent sending a message to a conversation that contains a user
-- on either end of a mutual block edge with the sender.
--
-- RLS can't directly express "no participant has blocked me / is blocked
-- by me" from an INSERT, so we use a trigger.

CREATE OR REPLACE FUNCTION check_message_not_blocked()
RETURNS TRIGGER AS $$
DECLARE
  blocked_count integer;
BEGIN
  SELECT COUNT(*) INTO blocked_count
  FROM conversation_participants cp
  WHERE cp.conversation_id = NEW.conversation_id
    AND cp.user_id <> NEW.sender_id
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_message_block_guard ON messages;

CREATE TRIGGER trg_message_block_guard
  BEFORE INSERT ON messages
  FOR EACH ROW
  EXECUTE FUNCTION check_message_not_blocked();
