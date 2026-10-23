-- Per-community bans + post permissions.

CREATE TABLE IF NOT EXISTS community_bans (
  community_id uuid NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  banned_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  reason text,
  banned_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_community_bans_user ON community_bans (user_id);
CREATE INDEX IF NOT EXISTS idx_community_bans_community ON community_bans (community_id);

ALTER TABLE community_bans ENABLE ROW LEVEL SECURITY;

-- Admins and moderators of the community can manage bans; anyone can see whether they're banned
CREATE POLICY "Mods can manage community bans"
  ON community_bans FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM community_members
      WHERE community_members.community_id = community_bans.community_id
        AND community_members.user_id = auth.uid()
        AND community_members.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Users can see their own bans"
  ON community_bans FOR SELECT
  USING (user_id = auth.uid());

-- Per-community post permissions.
--   'members'   : default — any member of the community can post
--   'mods'      : only admin/moderator roles can post (announcement-style)
--   'approval'  : anyone can post but posts stay in a queue until approved (future)
ALTER TABLE communities
  ADD COLUMN IF NOT EXISTS post_permission text NOT NULL DEFAULT 'members';

ALTER TABLE communities
  ADD CONSTRAINT communities_post_permission_valid
  CHECK (post_permission IN ('members', 'mods', 'approval'));
