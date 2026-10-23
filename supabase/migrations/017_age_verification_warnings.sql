-- When a user is reported as being under 21 and the report is credible,
-- mods issue an age-verification warning instead of silently banning. The
-- warning sits on the account as a sticky notice the user sees on every page
-- load until they verify (or 7 days pass and the account auto-suspends).

CREATE TABLE IF NOT EXISTS age_verification_warnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  issued_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  report_id uuid,          -- source user_report id (soft ref; may be deleted)
  reason text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz,
  resolution text,          -- 'verified', 'suspended', 'dismissed'
  UNIQUE (user_id, resolved_at)  -- only one unresolved warning at a time
);

CREATE INDEX IF NOT EXISTS idx_age_warnings_user ON age_verification_warnings (user_id);
CREATE INDEX IF NOT EXISTS idx_age_warnings_open
  ON age_verification_warnings (user_id) WHERE resolved_at IS NULL;

ALTER TABLE age_verification_warnings ENABLE ROW LEVEL SECURITY;

-- Users can see their own warnings
CREATE POLICY "Users see own age warnings"
  ON age_verification_warnings FOR SELECT
  USING (user_id = auth.uid());

-- Users can acknowledge their own open warning
CREATE POLICY "Users ack own age warnings"
  ON age_verification_warnings FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Mods can read & manage all warnings
CREATE POLICY "Mods read all age warnings"
  ON age_verification_warnings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

CREATE POLICY "Mods manage age warnings"
  ON age_verification_warnings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );
