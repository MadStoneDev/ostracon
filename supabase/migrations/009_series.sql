-- Lightweight series: group a user's own posts under a named series.
-- Slug is normalized (lowercase, hyphenated) for URL use; title is the display name.
-- Posts belong to at most one series per user. Position orders within the series.

ALTER TABLE fragments
  ADD COLUMN IF NOT EXISTS series_slug text,
  ADD COLUMN IF NOT EXISTS series_title text,
  ADD COLUMN IF NOT EXISTS series_position integer;

-- Slug must be kebab-case if present
ALTER TABLE fragments
  ADD CONSTRAINT fragments_series_slug_format
  CHECK (series_slug IS NULL OR series_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- If slug is set, title must also be set (denormalized for convenience)
ALTER TABLE fragments
  ADD CONSTRAINT fragments_series_title_with_slug
  CHECK ((series_slug IS NULL AND series_title IS NULL)
      OR (series_slug IS NOT NULL AND series_title IS NOT NULL));

-- Position only meaningful with a series
ALTER TABLE fragments
  ADD CONSTRAINT fragments_series_position_requires_slug
  CHECK (series_position IS NULL OR series_slug IS NOT NULL);

-- Query path: user's series in order
CREATE INDEX IF NOT EXISTS idx_fragments_user_series
  ON fragments (user_id, series_slug, series_position)
  WHERE series_slug IS NOT NULL AND deleted_at IS NULL;

-- Autocomplete path: distinct series titles per user
CREATE INDEX IF NOT EXISTS idx_fragments_user_series_title
  ON fragments (user_id, series_title)
  WHERE series_slug IS NOT NULL;
