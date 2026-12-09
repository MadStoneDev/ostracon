-- Fixture loaded before 018_comment_likes_settings: a comment like written
-- directly (as clients could until now), which 018 must keep, and a settings
-- object that already holds a server-only key (an old copy of the date of
-- birth) next to ordinary preferences, which 018 must leave as it is. Run as
-- postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000018aa1', 'pre-ada18@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000018aa2', 'pre-ben18@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-000000018aa1', 'preada18'),
  ('aaaaaaaa-0000-0000-0000-000000018aa2', 'preben18');
INSERT INTO public.fragments (id, user_id, content, published_at) VALUES
  ('f8f8f8f8-0000-0000-0000-000000018aa1', 'aaaaaaaa-0000-0000-0000-000000018aa1', '<p>pre</p>', now());
INSERT INTO public.fragment_comments (id, fragment_id, user_id, content) VALUES
  ('c8c8c8c8-0000-0000-0000-000000018aa1', 'f8f8f8f8-0000-0000-0000-000000018aa1',
   'aaaaaaaa-0000-0000-0000-000000018aa1', 'pre comment');
INSERT INTO public.comment_reactions (comment_id, user_id, type) VALUES
  ('c8c8c8c8-0000-0000-0000-000000018aa1', 'aaaaaaaa-0000-0000-0000-000000018aa2',
   'daa3148f-b839-4a06-8bb8-319bfe14a5cd');
INSERT INTO public.profile_private (user_id, date_of_birth, settings) VALUES
  ('aaaaaaaa-0000-0000-0000-000000018aa2', '1990-01-01',
   '{"date_of_birth": "1990-01-01", "blur_sensitive_content": false, "allow_messages": "everyone"}');
