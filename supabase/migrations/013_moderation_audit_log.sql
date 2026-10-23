-- Audit log for admin/moderator actions. Every privileged action (ban,
-- suspend, promote, delete content, resolve report, transfer community, etc.)
-- should log a row here so we can answer "who did what, when, and why".
CREATE TABLE IF NOT EXISTS moderation_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action text NOT NULL,             -- e.g. 'user.ban', 'user.promote', 'post.delete', 'report.resolve'
  target_type text,                 -- 'user' | 'post' | 'comment' | 'community' | 'report' | 'appeal'
  target_id text,                   -- free-form id of the affected entity
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON moderation_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON moderation_audit_log (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_target ON moderation_audit_log (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON moderation_audit_log (action, created_at DESC);

ALTER TABLE moderation_audit_log ENABLE ROW LEVEL SECURITY;

-- Only admins and moderators can read the log
CREATE POLICY "Mods can read audit log"
  ON moderation_audit_log FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

-- Writes happen from server actions via service role key; no client-side inserts
CREATE POLICY "Authenticated mods can write audit rows"
  ON moderation_audit_log FOR INSERT
  WITH CHECK (
    actor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );
