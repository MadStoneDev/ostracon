-- Fragment visibility / audience control.
--   'public'    : default — anyone can view, appears in all feeds and search
--   'followers' : only users who follow the author (+ the author) can view; feeds honour this
--   'mutuals'   : only users the author both follows and is followed by
--   'ghost'     : unlisted — anyone with the direct link can view, but hidden
--                 from every feed and from the author's profile listing
ALTER TABLE fragments
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';

ALTER TABLE fragments
  ADD CONSTRAINT fragments_visibility_valid
  CHECK (visibility IN ('public', 'followers', 'mutuals', 'ghost'));

-- Most feed queries filter on visibility + published; help them.
CREATE INDEX IF NOT EXISTS idx_fragments_visibility_published
  ON fragments (visibility, published_at DESC)
  WHERE is_draft = false AND deleted_at IS NULL;
