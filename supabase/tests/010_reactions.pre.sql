-- Fixture loaded before 010_reactions: likes written under 009 on a vent, a
-- quick thread and an NSFW post, which 010 must turn into the heart of each
-- post's set. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000010aa1', 'pre-author10@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000010aa2', 'pre-reader10@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-000000010aa1', 'preauthor10'),
  ('aaaaaaaa-0000-0000-0000-000000010aa2', 'prereader10');

INSERT INTO public.fragments (id, user_id, content, published_at) VALUES
  ('f1f1f1f1-0000-0000-0000-0000000010a1', 'aaaaaaaa-0000-0000-0000-000000010aa1', '<p>vent</p>', now());
INSERT INTO public.fragments (id, user_id, content, post_type, series_slug, series_title, published_at) VALUES
  ('f1f1f1f1-0000-0000-0000-0000000010a2', 'aaaaaaaa-0000-0000-0000-000000010aa1', '<p>thread</p>', 'thread', 'pre-thread', 'Pre thread', now());
INSERT INTO public.fragments (id, user_id, content, post_type, series_slug, series_title, is_nsfw, published_at) VALUES
  ('f1f1f1f1-0000-0000-0000-0000000010a3', 'aaaaaaaa-0000-0000-0000-000000010aa1', '<p>nsfw thread</p>', 'thread', 'pre-hot', 'Pre hot', true, now());

INSERT INTO public.fragment_reactions (fragment_id, user_id, type) VALUES
  ('f1f1f1f1-0000-0000-0000-0000000010a1', 'aaaaaaaa-0000-0000-0000-000000010aa2', 'daa3148f-b839-4a06-8bb8-319bfe14a5cd'),
  ('f1f1f1f1-0000-0000-0000-0000000010a2', 'aaaaaaaa-0000-0000-0000-000000010aa2', 'daa3148f-b839-4a06-8bb8-319bfe14a5cd'),
  ('f1f1f1f1-0000-0000-0000-0000000010a3', 'aaaaaaaa-0000-0000-0000-000000010aa2', 'daa3148f-b839-4a06-8bb8-319bfe14a5cd');
