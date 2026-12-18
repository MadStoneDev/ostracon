-- Before 033: posts scheduled the old way (a published_at in the future),
-- which 033 converts. Checked by 033_scheduled_posts.test.sql.
\set ON_ERROR_STOP on
\set QUIET on
INSERT INTO auth.users (id, email) VALUES ('aaaaaaaa-0000-0000-0000-000000037001', 'ada37@test.local');
INSERT INTO public.profiles (id, username) VALUES ('aaaaaaaa-0000-0000-0000-000000037001', 'ada37');
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at, is_anonymous) VALUES
  ('f3f3f3f3-0000-0000-0000-000000037001', 'aaaaaaaa-0000-0000-0000-000000037001', '<p>old style</p>', '2099-01-02 03:04:05+00', false),
  ('f3f3f3f3-0000-0000-0000-000000037002', 'aaaaaaaa-0000-0000-0000-000000037001', '<p>old style, anonymous</p>', '2099-01-02 03:04:05+00', true);
RESET ROLE;
