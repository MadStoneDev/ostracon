-- Tests for supabase/migrations/025_add_people_to_groups.sql. Run by
-- scripts/test-db.sh after 025 has been applied twice.
\set ON_ERROR_STOP on
\set QUIET on

CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: %', label;
  END IF;
  RAISE NOTICE 'ok - %', label;
END $$;

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', uid, false),
         set_config('request.jwt.claims',
           json_build_object('sub', uid, 'role', 'authenticated')::text, false);
$$;

CREATE FUNCTION pg_temp.fails(sql text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;

-- A started the group with B. C follows B. D takes messages from everyone.
-- E only takes messages from people they follow (the default) and follows
-- nobody. F blocked B.
\set A '''aaaaaaaa-0000-0000-0000-000000025001'''
\set B '''aaaaaaaa-0000-0000-0000-000000025002'''
\set C '''aaaaaaaa-0000-0000-0000-000000025003'''
\set D '''aaaaaaaa-0000-0000-0000-000000025004'''
\set E '''aaaaaaaa-0000-0000-0000-000000025005'''
\set F '''aaaaaaaa-0000-0000-0000-000000025006'''
\set G1 '''c5c5c5c5-0000-0000-0000-000000025001'''
\set G2 '''c5c5c5c5-0000-0000-0000-000000025002'''

SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'conversation_participants' AND column_name = 'invited_by'),
  'schema: invited_by');

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada25@test.local'), (:B, 'ben25@test.local'), (:C, 'cat25@test.local'),
  (:D, 'dan25@test.local'), (:E, 'eve25@test.local'), (:F, 'fay25@test.local');
INSERT INTO public.profiles (id, username, display_name) VALUES
  (:A, 'ada25', 'Ada'), (:B, 'ben25', 'Ben'), (:C, 'cat25', 'Cat'),
  (:D, 'dan25', NULL), (:E, 'eve25', NULL), (:F, 'fay25', NULL);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:C), (:D), (:E), (:F)
  ON CONFLICT (user_id) DO NOTHING;
UPDATE public.profile_private SET settings = COALESCE(settings, '{}'::jsonb) || '{"allow_messages": "everyone"}'::jsonb
 WHERE user_id = :D;
INSERT INTO public.follows (follower_id, following_id) VALUES (:C, :B);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:F, :B);

INSERT INTO conversations (id, is_group, title, initiated_by) VALUES (:G1, true, 'Allotment', :A);
INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES
  (:G1, :A, 'accepted'), (:G1, :B, 'accepted');

-- ---------------------------------------------------------------------------
-- Inviting
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :C) = 'pending',
  'invite: someone who follows you still gets an invite to accept');
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :D) = 'pending', 'invite: someone who takes messages from everyone too');
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :C) = 'pending', 'invite: inviting again changes nothing');
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :A) = 'accepted', 'invite: a member stays a member');
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c5c5c5c5-0000-0000-0000-000000025001', 'aaaaaaaa-0000-0000-0000-000000025005')$$),
  'invite: the request rules apply (E takes messages only from people they follow)');
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c5c5c5c5-0000-0000-0000-000000025001', 'aaaaaaaa-0000-0000-0000-000000025006')$$),
  'invite: not across a block');
SELECT FROM pg_temp.ok(
  (SELECT invited_by FROM conversation_participants WHERE conversation_id = :G1 AND user_id = :C) = :B,
  'invite: who invited is kept');

-- The invitee sees it as from B, can't read the group yet, can't change who invited them.
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT initiated_by FROM get_my_group_requests() WHERE conversation_id = :G1) = :B,
  'invite: the invite names who invited them, not who started the group');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G1), 'invite: nothing to read before accepting');
SELECT FROM pg_temp.ok(pg_temp.fails($$UPDATE conversation_participants SET invited_by = NULL WHERE conversation_id = 'c5c5c5c5-0000-0000-0000-000000025001' AND user_id = 'aaaaaaaa-0000-0000-0000-000000025003'$$),
  'invite: invited_by can''t be changed by the member');
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c5c5c5c5-0000-0000-0000-000000025001', 'aaaaaaaa-0000-0000-0000-000000025002')$$),
  'invite: someone only invited can''t invite others');

-- ---------------------------------------------------------------------------
-- Accepting posts "<inviter> added <name>"
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user(:C);
UPDATE conversation_participants SET status = 'accepted' WHERE conversation_id = :G1 AND user_id = :C;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT content FROM messages WHERE conversation_id = :G1 AND message_type = 'system' AND sender_id = :C) = 'added:' || :B,
  'accept: the group gets the notice, from the person who joined, naming who invited them');
SELECT FROM pg_temp.ok((SELECT last_message_preview FROM conversations WHERE id = :G1) = 'Ben added Cat',
  'accept: the inbox preview says "<inviter> added <name>"');
SELECT pg_temp.as_user(:C);
UPDATE conversation_participants SET last_read_at = now() WHERE conversation_id = :G1 AND user_id = :C;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM messages WHERE conversation_id = :G1 AND message_type = 'system') = 1,
  'accept: reading again doesn''t post another notice');
RESET ROLE;

-- The people a group started with get no notice when they accept.
INSERT INTO conversations (id, is_group, title, initiated_by) VALUES (:G2, true, NULL, :A);
INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES
  (:G2, :A, 'accepted'), (:G2, :B, 'accepted'), (:G2, :D, 'pending');
SET ROLE authenticated;
SELECT pg_temp.as_user(:D);
UPDATE conversation_participants SET status = 'accepted' WHERE conversation_id = :G2 AND user_id = :D;
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G2), 'accept: no notice for a starting member');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 50 people at most
-- ---------------------------------------------------------------------------
-- G1 has A, B, C (accepted) and D (invited): fill it to 50 with test people.
INSERT INTO auth.users (id, email)
SELECT ('dddddddd-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'fill' || g || '@test.local' FROM generate_series(1, 47) g;
INSERT INTO public.profiles (id, username)
SELECT ('dddddddd-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'fill25_' || g FROM generate_series(1, 47) g;
INSERT INTO conversation_participants (conversation_id, user_id, status)
SELECT :G1, ('dddddddd-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'accepted' FROM generate_series(1, 46) g;
SELECT FROM pg_temp.ok((SELECT count(*) FROM conversation_participants WHERE conversation_id = :G1 AND status <> 'left') = 50, 'full: 50 in the group');
SELECT FROM pg_temp.ok(
  pg_temp.fails($$INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES ('c5c5c5c5-0000-0000-0000-000000025001', 'dddddddd-0000-0000-0000-000000000047', 'accepted')$$),
  'full: the database refuses a 51st');
UPDATE public.profile_private SET settings = COALESCE(settings, '{}'::jsonb) || '{"allow_messages": "everyone"}'::jsonb WHERE user_id = :E;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c5c5c5c5-0000-0000-0000-000000025001', 'aaaaaaaa-0000-0000-0000-000000025005')$$),
  'full: no invites past 50');
-- Someone leaving makes room.
SELECT pg_temp.as_user(:C);
SELECT public.leave_group(:G1);
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :E) = 'pending', 'full: room again once someone leaves');
-- C, who left, can't be invited back while it's full.
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c5c5c5c5-0000-0000-0000-000000025001', 'aaaaaaaa-0000-0000-0000-000000025003')$$),
  'full: and full again');
RESET ROLE;

-- Clean up
DELETE FROM public.conversations WHERE id IN (:G1, :G2);
DELETE FROM public.profiles WHERE id IN (:A, :B, :C, :D, :E, :F) OR username LIKE 'fill25_%';
DELETE FROM auth.users WHERE id IN (:A, :B, :C, :D, :E, :F) OR email LIKE 'fill%@test.local';
