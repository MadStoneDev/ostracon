-- Fixture loaded before 008_feeds: an author's comment on their own anonymous
-- post (and the notification it sent), written under 007, which 008 must
-- turn into "Anonymous · author". Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000008a1', 'pre-author8@test.local'),
  ('aaaaaaaa-0000-0000-0000-0000000008a2', 'pre-reader8@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000008a1', 'preauthor8'),
  ('aaaaaaaa-0000-0000-0000-0000000008a2', 'prereader8');

INSERT INTO public.fragments (id, user_id, content, is_anonymous, published_at) VALUES
  ('f8f8f8f8-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000008a1', '<p>pre anon</p>', true, now());
INSERT INTO public.fragment_comments (id, fragment_id, user_id, content) VALUES
  -- The author on their own anonymous post: becomes "Anonymous · author".
  ('c8c8c8c8-0000-0000-0000-0000000000a1', 'f8f8f8f8-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000008a1', 'author reply'),
  -- Someone else on it: untouched.
  ('c8c8c8c8-0000-0000-0000-0000000000a2', 'f8f8f8f8-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000008a2', 'reader comment');
INSERT INTO public.notifications (user_id, actor_id, type, fragment_id, comment_id) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000008a2', 'aaaaaaaa-0000-0000-0000-0000000008a1', 'mention',
   'f8f8f8f8-0000-0000-0000-0000000000a1', 'c8c8c8c8-0000-0000-0000-0000000000a1');
