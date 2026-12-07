-- Fixture loaded after 001 and before 002_dm_safety, to check how 002 treats
-- existing data. Run as postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'b@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'c@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'staff@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'e@test.local');

INSERT INTO public.profiles (id, username, is_moderator) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'alice', false),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bob', false),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'carol', false),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'staffer', true),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'eve', false);

-- A "group" of 2 that the old rules auto-accepted, and a real group of 3.
INSERT INTO public.conversations (id, is_group, is_accepted, initiated_by) VALUES
  ('cccccccc-0000-0000-0000-000000000001', true, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('cccccccc-0000-0000-0000-000000000002', true, true, 'aaaaaaaa-0000-0000-0000-000000000001');

INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003');
