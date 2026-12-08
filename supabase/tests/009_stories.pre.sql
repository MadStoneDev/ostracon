-- Fixture loaded before 009_stories: series written under 008, which 009
-- must carry over as stories. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000009a1', 'pre-author9@test.local'),
  ('aaaaaaaa-0000-0000-0000-0000000009a2', 'pre-reader9@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000009a1', 'preauthor9'),
  ('aaaaaaaa-0000-0000-0000-0000000009a2', 'prereader9');

-- "The Lighthouse": three parts saved out of order (2, 1, no number), the
-- newest with a changed title; all NSFW; mixed content warnings.
INSERT INTO public.fragments
  (id, user_id, content, title, series_slug, series_title, series_position,
   is_nsfw, content_warning, published_at, created_at, updated_at) VALUES
  ('f9f9f9f9-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>two</p>', 'Second',
   'the-lighthouse', 'Lighthouse', 2, true, 'grief', now(), now() - interval '3 days', '2026-01-01T00:00:00Z'),
  ('f9f9f9f9-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>one</p>', 'First',
   'the-lighthouse', 'Lighthouse', 1, true, NULL, now(), now() - interval '2 days', '2026-01-01T00:00:00Z'),
  ('f9f9f9f9-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>three</p>', 'Third',
   'the-lighthouse', 'The Lighthouse', NULL, true, NULL, now(), now() - interval '1 day', '2026-01-01T00:00:00Z'),
  -- "Salt": one SFW part with a content warning, plus a draft.
  ('f9f9f9f9-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>salt</p>', NULL,
   'salt', 'Salt', 1, false, 'loss', now(), now(), now()),
  ('f9f9f9f9-0000-0000-0000-0000000000b2', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>salt 2</p>', NULL,
   'salt', 'Salt', 2, false, 'loss', NULL, now(), now()),
  -- Not in a series: untouched.
  ('f9f9f9f9-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000009a1', '<p>plain</p>', NULL,
   NULL, NULL, NULL, false, NULL, now(), now(), now());
UPDATE public.fragments SET is_draft = true WHERE id = 'f9f9f9f9-0000-0000-0000-0000000000b2';

INSERT INTO public.series_follows (user_id, author_id, series_slug) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000009a2', 'aaaaaaaa-0000-0000-0000-0000000009a1', 'the-lighthouse');
