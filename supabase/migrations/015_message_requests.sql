-- Consent handshake for DMs: a conversation started by someone who isn't
-- followed by the recipient lands in a "Requests" tray until accepted.
-- Once accepted, it behaves like any other conversation.
--
-- `initiated_by` records who started the convo so we can show the recipient
-- the right accept/decline UI. Existing conversations are assumed accepted.

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS is_accepted boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS initiated_by uuid REFERENCES profiles(id) ON DELETE SET NULL;

-- Index the unaccepted tray lookup
CREATE INDEX IF NOT EXISTS idx_conversations_pending
  ON conversations (is_accepted)
  WHERE is_accepted = false;
