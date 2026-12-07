-- Tests for supabase/migrations/002_dm_safety.sql. Run by scripts/test-db.sh
-- after the baseline, 001, 002_dm_safety.pre.sql and 002 (twice).
-- Users: alice (A), bob (B), carol (C), staffer (moderator), eve (E).
\set ON_ERROR_STOP on
\set QUIET on

-- Helper (postgres-owned, temp): assertions raise so psql stops on the first
-- failure. Each user switch sets request.jwt.claim.sub (older auth.uid()) and
-- request.jwt.claims (newer auth.uid()).
CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: %', label;
  END IF;
  RAISE NOTICE 'ok - %', label;
END $$;

\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''aaaaaaaa-0000-0000-0000-000000000002'''
\set C '''aaaaaaaa-0000-0000-0000-000000000003'''
\set S '''aaaaaaaa-0000-0000-0000-000000000004'''
\set E '''aaaaaaaa-0000-0000-0000-000000000005'''

-- ---------------------------------------------------------------------------
-- Existing data
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT NOT is_accepted FROM conversations WHERE id = 'cccccccc-0000-0000-0000-000000000001'),
  'existing 2-person group moved back to requests');
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'cccccccc-0000-0000-0000-000000000002'),
  'existing 3-person group stays accepted');

-- ---------------------------------------------------------------------------
-- Conversation rules, as users
-- ---------------------------------------------------------------------------
SET ROLE authenticated;

-- A starts a 1:1 with B (B does not follow A): a request.
SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
INSERT INTO conversations (id, is_group, is_accepted, initiated_by)
  VALUES ('dddddddd-0000-0000-0000-000000000001', false, true, :A);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  ('dddddddd-0000-0000-0000-000000000001', :A),
  ('dddddddd-0000-0000-0000-000000000001', :B);
SELECT FROM pg_temp.ok(
  (SELECT NOT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000001'),
  '1:1 from a stranger starts as a request');

-- A third participant can't join a 1:1.
DO $$ BEGIN
  INSERT INTO conversation_participants (conversation_id, user_id)
    VALUES ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000005');
  RAISE EXCEPTION 'FAIL: third participant added to a 1:1';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - 1:1 is limited to 2 participants';
END $$;

-- is_group can't be flipped to dodge the rules.
DO $$ BEGIN
  UPDATE conversations SET is_group = true WHERE id = 'dddddddd-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'FAIL: is_group changed';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - is_group cannot be changed';
END $$;

-- A "group" with only A and B is a request, as a 1:1 would be.
INSERT INTO conversations (id, is_group, is_accepted, initiated_by)
  VALUES ('dddddddd-0000-0000-0000-000000000002', true, true, :A);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  ('dddddddd-0000-0000-0000-000000000002', :A),
  ('dddddddd-0000-0000-0000-000000000002', :B);
SELECT FROM pg_temp.ok(
  (SELECT NOT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000002'),
  'group of 2 starts as a request');

-- The initiator can't accept it.
DO $$ BEGIN
  UPDATE conversations SET is_accepted = true WHERE id = 'dddddddd-0000-0000-0000-000000000002';
  RAISE EXCEPTION 'FAIL: initiator accepted own group-of-2 request';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - initiator cannot accept a group-of-2 request';
END $$;

-- A group of 3 skips the request tray.
INSERT INTO conversations (id, is_group, is_accepted, initiated_by)
  VALUES ('dddddddd-0000-0000-0000-000000000003', true, false, :A);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  ('dddddddd-0000-0000-0000-000000000003', :A),
  ('dddddddd-0000-0000-0000-000000000003', :B),
  ('dddddddd-0000-0000-0000-000000000003', :C);
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000003'),
  'group of 3 is accepted');

-- A group of 2 that grows to 3 is accepted.
INSERT INTO conversation_participants (conversation_id, user_id)
  VALUES ('dddddddd-0000-0000-0000-000000000002', :C);
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000002'),
  'group reaching 3 participants is accepted');

-- When C leaves the group of 3, it goes back to a request.
SELECT set_config('request.jwt.claim.sub', :C, false), set_config('request.jwt.claims', json_build_object('sub', :C, 'role', 'authenticated')::text, false) \g /dev/null
DELETE FROM conversation_participants
 WHERE conversation_id = 'dddddddd-0000-0000-0000-000000000003' AND user_id = :C;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT NOT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000003'),
  'group dropping below 3 goes back to a request');
SET ROLE authenticated;

-- B can accept a request A sent.
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
UPDATE conversations SET is_accepted = true WHERE id = 'dddddddd-0000-0000-0000-000000000003';
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000003'),
  'recipient can accept a shrunken group');

-- B follows A: a group of 2 from A is auto-accepted (normal 1:1 rule).
INSERT INTO follows (follower_id, following_id) VALUES (:B, :A);
SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
INSERT INTO conversations (id, is_group, initiated_by)
  VALUES ('dddddddd-0000-0000-0000-000000000004', true, :A);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  ('dddddddd-0000-0000-0000-000000000004', :A),
  ('dddddddd-0000-0000-0000-000000000004', :B);
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000004'),
  'group of 2 auto-accepts when the recipient follows the initiator');

INSERT INTO conversations (id, is_group, initiated_by)
  VALUES ('dddddddd-0000-0000-0000-000000000005', false, :A);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  ('dddddddd-0000-0000-0000-000000000005', :A),
  ('dddddddd-0000-0000-0000-000000000005', :B);
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000005'),
  '1:1 auto-accepts when the recipient follows the initiator');

-- ---------------------------------------------------------------------------
-- Messages: RLS, block trigger, length and rate backstops
-- ---------------------------------------------------------------------------
INSERT INTO messages (id, conversation_id, sender_id, content)
  VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', :A, 'hello bob');
SELECT FROM pg_temp.ok(true, 'participant can send a message');

DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'spoofed');
  RAISE EXCEPTION 'FAIL: sent as someone else';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - RLS still stops sending as another user';
END $$;

DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', repeat('x', 4001));
  RAISE EXCEPTION 'FAIL: 4001-character message accepted';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - message text is capped at 4000 characters';
END $$;

-- Block trigger still applies.
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (:B, :A);
SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'after block');
  RAISE EXCEPTION 'FAIL: message sent across a block';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE 'Message blocked%' THEN RAISE; END IF;
  RAISE NOTICE 'ok - block trigger still stops messages';
END $$;
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
DELETE FROM blocked_users WHERE blocker_id = :B AND blocked_id = :A;

-- Rate limit: A has sent 1; 29 more pass, the 31st in a minute fails.
SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
INSERT INTO messages (conversation_id, sender_id, content)
  SELECT 'dddddddd-0000-0000-0000-000000000003', :A, 'msg ' || g FROM generate_series(1, 29) g;
SELECT FROM pg_temp.ok(true, '30 messages in a minute are allowed');
DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('dddddddd-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'one too many');
  RAISE EXCEPTION 'FAIL: 31st message in a minute accepted';
EXCEPTION WHEN program_limit_exceeded THEN
  RAISE NOTICE 'ok - 31st message in a minute is refused';
END $$;

-- ---------------------------------------------------------------------------
-- Message reports
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
SELECT public.report_message('eeeeeeee-0000-0000-0000-000000000001', 'harassment', ' keeps messaging me ') AS report_id \gset
SELECT FROM pg_temp.ok(:'report_id' IS NOT NULL, 'recipient can report a message');
SELECT FROM pg_temp.ok(
  (SELECT message_content = 'hello bob' AND reported_user_id = :A AND reporter_id = :B
          AND conversation_id = 'dddddddd-0000-0000-0000-000000000001'
          AND details = 'keeps messaging me' AND source = 'user' AND status = 'pending'
     FROM message_reports WHERE id = :'report_id'),
  'report copies the message, conversation and both users');

DO $$ BEGIN
  PERFORM public.report_message('eeeeeeee-0000-0000-0000-000000000001', 'spam', NULL);
  RAISE EXCEPTION 'FAIL: duplicate report accepted';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'ok - one report per message per user';
END $$;

DO $$ BEGIN
  PERFORM public.report_message('eeeeeeee-0000-0000-0000-000000000001', 'not-a-reason', NULL);
  RAISE EXCEPTION 'FAIL: bad reason accepted';
EXCEPTION WHEN invalid_parameter_value THEN
  RAISE NOTICE 'ok - unknown reason refused';
END $$;

DO $$ BEGIN
  INSERT INTO message_reports (conversation_id, reporter_id, reason)
    VALUES ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'spam');
  RAISE EXCEPTION 'FAIL: direct insert into message_reports';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - users cannot insert reports directly';
END $$;

SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
DO $$ BEGIN
  PERFORM public.report_message('eeeeeeee-0000-0000-0000-000000000001', 'spam', NULL);
  RAISE EXCEPTION 'FAIL: sender reported own message';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - sender cannot report own message';
END $$;
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM message_reports), 'reported user cannot see the report');

SELECT set_config('request.jwt.claim.sub', :E, false), set_config('request.jwt.claims', json_build_object('sub', :E, 'role', 'authenticated')::text, false) \g /dev/null
DO $$ BEGIN
  PERFORM public.report_message('eeeeeeee-0000-0000-0000-000000000001', 'spam', NULL);
  RAISE EXCEPTION 'FAIL: outsider reported a message';
EXCEPTION WHEN no_data_found THEN
  RAISE NOTICE 'ok - non-participant cannot report (or see) the message';
END $$;
UPDATE message_reports SET status = 'resolved';
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM message_reports), 'outsider cannot see or change reports');

SELECT set_config('request.jwt.claim.sub', :S, false), set_config('request.jwt.claims', json_build_object('sub', :S, 'role', 'authenticated')::text, false) \g /dev/null
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM message_reports), 'staff can read message reports');
UPDATE message_reports SET status = 'resolved', resolved_by = :S, resolved_at = now() WHERE id = :'report_id';
SELECT FROM pg_temp.ok(
  (SELECT status = 'resolved' FROM message_reports WHERE id = :'report_id'),
  'staff can resolve a message report');

-- ---------------------------------------------------------------------------
-- Soft delete and decline
-- ---------------------------------------------------------------------------
-- Messages: only the sender, and only is_deleted false -> true.
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
UPDATE messages SET is_deleted = true WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
SELECT set_config('request.jwt.claim.sub', :A, false), set_config('request.jwt.claims', json_build_object('sub', :A, 'role', 'authenticated')::text, false) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT NOT is_deleted FROM messages WHERE id = 'eeeeeeee-0000-0000-0000-000000000001'),
  'recipient cannot delete the sender''s message');
DO $$ BEGIN
  UPDATE messages SET content = 'edited' WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'FAIL: sender edited a message';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - messages cannot be edited';
END $$;
UPDATE messages SET is_deleted = true
 WHERE conversation_id = 'dddddddd-0000-0000-0000-000000000003' AND content = 'msg 1';
SELECT FROM pg_temp.ok(
  (SELECT is_deleted FROM messages WHERE conversation_id = 'dddddddd-0000-0000-0000-000000000003' AND content = 'msg 1'),
  'sender can soft-delete own message');
DO $$ BEGIN
  UPDATE messages SET is_deleted = false
   WHERE conversation_id = 'dddddddd-0000-0000-0000-000000000003' AND content = 'msg 1';
  RAISE EXCEPTION 'FAIL: message undeleted';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - deleted messages stay deleted';
END $$;

-- Requests: the initiator can't delete their own request, nobody can delete
-- an accepted conversation this way.
DELETE FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000001';
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
DELETE FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000005';
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM conversations
    WHERE id IN ('dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000005')),
  'initiator cannot delete a request; accepted chats are not deletable');
SET ROLE authenticated;

-- Declining the request deletes the conversation; the report stays.
SELECT set_config('request.jwt.claim.sub', :B, false), set_config('request.jwt.claims', json_build_object('sub', :B, 'role', 'authenticated')::text, false) \g /dev/null
DELETE FROM conversations WHERE id = 'dddddddd-0000-0000-0000-000000000001';
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM messages WHERE id = 'eeeeeeee-0000-0000-0000-000000000001'),
  'declining deleted the conversation and its messages');
SELECT FROM pg_temp.ok(
  (SELECT message_content = 'hello bob' FROM message_reports WHERE id = :'report_id'),
  'report survives the conversation being deleted');

\echo 'All 002_dm_safety tests passed'
