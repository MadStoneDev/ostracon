-- Curated sensitive-tag vocabulary for content filtering.
-- Categories: 'kink' (discovery/content descriptor), 'trigger' (warning), 'theme' (mood/topic).
-- Posts tag via the existing fragments_tags table. Users filter via settings
-- (content_tag_blocklist, content_tag_mutelist) — both store tag slugs.

ALTER TABLE tags
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS is_sensitive boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS description text;

-- Backfill slug from the existing tag text for any rows without one
UPDATE tags
SET slug = lower(regexp_replace(trim(tag), '[^a-zA-Z0-9]+', '-', 'g'))
WHERE slug IS NULL;

-- Trim leading/trailing hyphens after regex backfill
UPDATE tags
SET slug = trim(both '-' from slug)
WHERE slug LIKE '-%' OR slug LIKE '%-';

ALTER TABLE tags
  ALTER COLUMN slug SET NOT NULL;

ALTER TABLE tags
  ADD CONSTRAINT tags_slug_format
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE tags
  ADD CONSTRAINT tags_category_valid
  CHECK (category IS NULL OR category IN ('kink', 'trigger', 'theme'));

CREATE UNIQUE INDEX IF NOT EXISTS tags_slug_key ON tags (slug);
CREATE INDEX IF NOT EXISTS idx_tags_sensitive ON tags (is_sensitive) WHERE is_sensitive = true;

-- Seed a curated vocabulary. Conservative list — expand per community feedback.
-- Slug is authoritative for filters; tag text is the display label.
INSERT INTO tags (tag, slug, category, is_sensitive, description) VALUES
  -- Triggers (content warnings)
  ('Violence',        'violence',        'trigger', true, 'Graphic physical violence or injury'),
  ('Self-harm',       'self-harm',       'trigger', true, 'Depictions of self-harm or suicidal ideation'),
  ('Depression',      'depression',      'trigger', true, 'Heavy depression or despair themes'),
  ('Eating disorder', 'eating-disorder', 'trigger', true, 'Eating disorders or disordered eating'),
  ('Abuse',           'abuse',           'trigger', true, 'Physical, emotional, or domestic abuse'),
  ('Substance use',   'substance-use',   'trigger', true, 'Heavy alcohol, drug, or substance abuse'),
  ('Grief',           'grief',           'trigger', true, 'Death and bereavement'),
  ('Body horror',     'body-horror',     'trigger', true, 'Body horror or medical gore'),

  -- Kinks / adult content descriptors
  ('BDSM',            'bdsm',            'kink', true, 'BDSM themes and dynamics'),
  ('Dom/sub',         'dom-sub',         'kink', true, 'Dominance and submission dynamics'),
  ('Rough sex',       'rough-sex',       'kink', true, 'Explicit rough consensual sex'),
  ('Praise kink',     'praise-kink',     'kink', true, 'Praise and affirmation kink'),
  ('Degradation',     'degradation',     'kink', true, 'Degradation or humiliation play'),
  ('Dead Dove',       'dead-dove',       'kink', true, 'Dark content, author has marked it deliberately uncomfortable'),
  ('Non-con',         'non-con',         'kink', true, 'Fictional non-consensual content'),
  ('Dub-con',         'dub-con',         'kink', true, 'Fictional dubious-consent content'),

  -- Themes (soft filters)
  ('Angst',           'angst',           'theme', false, 'Emotional distress and heavy feelings'),
  ('Fluff',           'fluff',           'theme', false, 'Light, warm, comforting'),
  ('Slow burn',       'slow-burn',       'theme', false, 'Slow-burn romantic tension'),
  ('Enemies to lovers','enemies-to-lovers','theme', false, 'Enemies-to-lovers arc'),
  ('Hurt/Comfort',    'hurt-comfort',    'theme', false, 'Hurt and comfort'),
  ('AU',              'au',              'theme', false, 'Alternate universe')
ON CONFLICT (slug) DO UPDATE SET
  category = EXCLUDED.category,
  is_sensitive = EXCLUDED.is_sensitive,
  description = EXCLUDED.description;
