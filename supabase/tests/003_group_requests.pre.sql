-- Fixture loaded after 002 (and its tests) and before 003_group_requests, to
-- check how 003 treats existing groups. Run as postgres. New users, so the
-- 002 tests' follows and blocks don't interfere.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000006', 'f@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000007', 'g@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000008', 'h@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000000009', 'i@test.local'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'k@test.local'),
  ('aaaaaaaa-0000-0000-0000-00000000000b', 'l@test.local'),
  ('aaaaaaaa-0000-0000-0000-00000000000c', 'm@test.local');

INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000006', 'frank'),
  ('aaaaaaaa-0000-0000-0000-000000000007', 'gina'),
  ('aaaaaaaa-0000-0000-0000-000000000008', 'hugo'),
  ('aaaaaaaa-0000-0000-0000-000000000009', 'iris'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'kai'),
  ('aaaaaaaa-0000-0000-0000-00000000000b', 'lena'),
  ('aaaaaaaa-0000-0000-0000-00000000000c', 'milo');

-- "Allow messages": H, I and M accept everyone, K accepts nobody, L has no
-- settings row (the default, followers only).
INSERT INTO public.profile_private (user_id, settings) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000008', '{"allow_messages": "everyone"}'),
  ('aaaaaaaa-0000-0000-0000-000000000009', '{"allow_messages": "everyone"}'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', '{"allow_messages": "none"}'),
  ('aaaaaaaa-0000-0000-0000-00000000000c', '{"allow_messages": "everyone"}')
ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings;

-- G follows F. M has blocked F.
INSERT INTO public.follows (follower_id, following_id) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000006');
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES
  ('aaaaaaaa-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-000000000006');

-- An existing group by F with G (follows F), H (has posted) and I (neither),
-- and a 2-person "group" F + I that 002 moved back to requests.
INSERT INTO public.conversations (id, is_group, is_accepted, initiated_by) VALUES
  ('ffffffff-0000-0000-0000-000000000001', true, true, 'aaaaaaaa-0000-0000-0000-000000000006'),
  ('ffffffff-0000-0000-0000-000000000002', true, false, 'aaaaaaaa-0000-0000-0000-000000000006');

INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES
  ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000006'),
  ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000007'),
  ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000008'),
  ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000009'),
  ('ffffffff-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000006'),
  ('ffffffff-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000009');

UPDATE public.conversations SET is_accepted = false
 WHERE id = 'ffffffff-0000-0000-0000-000000000002';

INSERT INTO public.messages (conversation_id, sender_id, content) VALUES
  ('ffffffff-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000008', 'hi all');
