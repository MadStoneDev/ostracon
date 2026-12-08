-- Fixture loaded before 017_message_reaction_removals: a reaction row left
-- with no reactions (how the app's older toggle could leave one), which 017
-- must mark removed, and a live one, which it must leave alone. Run as
-- postgres.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000017aa1', 'pre-ada17@test.local'),
  ('aaaaaaaa-0000-0000-0000-000000017aa2', 'pre-ben17@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('aaaaaaaa-0000-0000-0000-000000017aa1', 'preada17'),
  ('aaaaaaaa-0000-0000-0000-000000017aa2', 'preben17');
INSERT INTO public.conversations (id, is_group, initiated_by)
  VALUES ('cccccccc-0000-0000-0000-000000017aa1', false, 'aaaaaaaa-0000-0000-0000-000000017aa1');
INSERT INTO public.conversation_participants (conversation_id, user_id, status) VALUES
  ('cccccccc-0000-0000-0000-000000017aa1', 'aaaaaaaa-0000-0000-0000-000000017aa1', 'accepted'),
  ('cccccccc-0000-0000-0000-000000017aa1', 'aaaaaaaa-0000-0000-0000-000000017aa2', 'accepted');
INSERT INTO public.messages (id, conversation_id, sender_id, content) VALUES
  ('dddddddd-0000-0000-0000-000000017aa1', 'cccccccc-0000-0000-0000-000000017aa1', 'aaaaaaaa-0000-0000-0000-000000017aa1', 'one'),
  ('dddddddd-0000-0000-0000-000000017aa2', 'cccccccc-0000-0000-0000-000000017aa1', 'aaaaaaaa-0000-0000-0000-000000017aa1', 'two');
INSERT INTO public.message_reactions (message_id, user_id, emojis) VALUES
  ('dddddddd-0000-0000-0000-000000017aa1', 'aaaaaaaa-0000-0000-0000-000000017aa2', '[]'),
  ('dddddddd-0000-0000-0000-000000017aa2', 'aaaaaaaa-0000-0000-0000-000000017aa2', '["hug"]');
