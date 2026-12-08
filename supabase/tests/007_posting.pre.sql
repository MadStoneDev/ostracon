-- Fixture loaded before 007_posting, to check it carries over the old
-- client-side NSFW setting. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000007a1', 'nsfw-yes7@test.local'),
  ('aaaaaaaa-0000-0000-0000-0000000007a2', 'nsfw-no7@test.local'),
  ('aaaaaaaa-0000-0000-0000-0000000007a3', 'nsfw-nodob7@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000007a1', 'nsfwyes7'),
  ('aaaaaaaa-0000-0000-0000-0000000007a2', 'nsfwno7'),
  ('aaaaaaaa-0000-0000-0000-0000000007a3', 'nsfwnodob7');
INSERT INTO public.profile_private (user_id, date_of_birth, settings) VALUES
  ('aaaaaaaa-0000-0000-0000-0000000007a1', '1990-01-01', '{"allow_sensitive_content": true, "blur_sensitive_content": false}'),
  ('aaaaaaaa-0000-0000-0000-0000000007a2', '1990-01-01', '{"allow_sensitive_content": false}'),
  ('aaaaaaaa-0000-0000-0000-0000000007a3', NULL, '{"allow_sensitive_content": true}');
