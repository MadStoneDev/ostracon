-- Let community mods see and resolve reports against their own community's
-- posts. We copy the post's community_id onto each report row on insert so
-- RLS policies can key off it without joining fragments every time.

ALTER TABLE posts_moderation
  ADD COLUMN IF NOT EXISTS community_id uuid REFERENCES communities(id) ON DELETE CASCADE;

ALTER TABLE fragment_flags
  ADD COLUMN IF NOT EXISTS community_id uuid REFERENCES communities(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_posts_moderation_community
  ON posts_moderation (community_id, status);
CREATE INDEX IF NOT EXISTS idx_fragment_flags_community
  ON fragment_flags (community_id, created_at DESC);

-- Backfill existing rows
UPDATE posts_moderation pm
SET community_id = f.community_id
FROM fragments f
WHERE pm.post_id = f.id AND pm.community_id IS NULL AND f.community_id IS NOT NULL;

UPDATE fragment_flags ff
SET community_id = f.community_id
FROM fragments f
WHERE ff.fragment_id = f.id AND ff.community_id IS NULL AND f.community_id IS NOT NULL;

-- Auto-copy community_id on future inserts
CREATE OR REPLACE FUNCTION copy_community_to_report()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.community_id IS NULL THEN
    SELECT f.community_id INTO NEW.community_id
    FROM fragments f
    WHERE f.id = COALESCE(NEW.post_id, NEW.fragment_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_posts_moderation_community ON posts_moderation;
CREATE TRIGGER trg_posts_moderation_community
  BEFORE INSERT ON posts_moderation
  FOR EACH ROW EXECUTE FUNCTION copy_community_to_report();

DROP TRIGGER IF EXISTS trg_fragment_flags_community ON fragment_flags;
CREATE TRIGGER trg_fragment_flags_community
  BEFORE INSERT ON fragment_flags
  FOR EACH ROW EXECUTE FUNCTION copy_community_to_report();

-- RLS: community admins and moderators can read + update reports for their community
CREATE POLICY "Community mods can read posts_moderation for their community"
  ON posts_moderation FOR SELECT
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = posts_moderation.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can resolve posts_moderation for their community"
  ON posts_moderation FOR UPDATE
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = posts_moderation.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can read fragment_flags for their community"
  ON fragment_flags FOR SELECT
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = fragment_flags.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can delete fragment_flags for their community"
  ON fragment_flags FOR DELETE
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = fragment_flags.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );
