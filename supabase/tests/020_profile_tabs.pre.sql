-- Fixture loaded before 020_profile_tabs: a bio over 500 characters
-- already in the table (written before the limit). 020 must apply anyway
-- (the check is NOT VALID) and leave it alone. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000020aa1', 'pre-ada20@test.local');
INSERT INTO public.profiles (id, username, bio) VALUES
  ('aaaaaaaa-0000-0000-0000-000000020aa1', 'preada20', repeat('x', 600));
