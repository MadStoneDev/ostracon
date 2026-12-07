-- Tests for supabase/migrations/003_group_requests.sql. Run by
-- scripts/test-db.sh after 003_group_requests.pre.sql and 003 (twice).
-- Users: frank (F, creates the groups), gina (G, follows F), hugo (H, allows
-- everyone), iris (I, allows everyone), kai (K, allows nobody), lena (L,
-- default: followers only), milo (M, has blocked F).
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

CREATE FUNCTION pg_temp.status_of(conv uuid, member uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT status FROM public.conversation_participants
   WHERE conversation_id = conv AND user_id = member;
$$;

\set F '''aaaaaaaa-0000-0000-0000-000000000006'''
\set G '''aaaaaaaa-0000-0000-0000-000000000007'''
\set H '''aaaaaaaa-0000-0000-0000-000000000008'''
\set I '''aaaaaaaa-0000-0000-0000-000000000009'''
\set K '''aaaaaaaa-0000-0000-0000-00000000000a'''
\set L '''aaaaaaaa-0000-0000-0000-00000000000b'''
\set M '''aaaaaaaa-0000-0000-0000-00000000000c'''
\set OLD1 '''ffffffff-0000-0000-0000-000000000001'''
\set OLD2 '''ffffffff-0000-0000-0000-000000000002'''
\set G1 '''abababab-0000-0000-0000-000000000001'''
\set G2 '''abababab-0000-0000-0000-000000000002'''
\set EMPTY '''abababab-0000-0000-0000-000000000003'''

-- ---------------------------------------------------------------------------
-- Existing data
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(pg_temp.status_of(:OLD1, :F) = 'accepted', 'existing group: creator stays accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:OLD1, :G) = 'accepted', 'existing group: member who follows the creator stays accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:OLD1, :H) = 'accepted', 'existing group: member who has posted stays accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:OLD1, :I) = 'pending', 'existing group: member who never opted in becomes pending');
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = :OLD2)
    AND pg_temp.status_of(:OLD2, :I) = 'pending',
  'group that 002 moved to requests: accepted, member pending instead');
SELECT FROM pg_temp.ok(
  NOT EXISTS (
    SELECT 1 FROM conversation_participants cp
      JOIN conversations c ON c.id = cp.conversation_id
     WHERE NOT COALESCE(c.is_group, false) AND cp.status <> 'accepted'),
  '1:1 participants are all accepted');

-- ---------------------------------------------------------------------------
-- message_permission, as F
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :F, false), set_config('request.jwt.claims', json_build_object('sub', :F, 'role', 'authenticated')::text, false) \g /dev/null

SELECT FROM pg_temp.ok(message_permission(:F) = 'self', 'permission: self');
SELECT FROM pg_temp.ok(message_permission(:G) = 'follows_you', 'permission: follower');
SELECT FROM pg_temp.ok(message_permission(:I) = 'ok', 'permission: allows everyone');
SELECT FROM pg_temp.ok(message_permission(:K) = 'none', 'permission: allows nobody');
SELECT FROM pg_temp.ok(message_permission(:L) = 'followers_only', 'permission: default is followers only');
SELECT FROM pg_temp.ok(message_permission(:M) = 'blocked', 'permission: blocked');

-- ---------------------------------------------------------------------------
-- Creating groups, as F
-- ---------------------------------------------------------------------------
INSERT INTO conversations (id, is_group, title, initiated_by) VALUES (:G1, true, 'g1', :F);
INSERT INTO conversation_participants (conversation_id, user_id) VALUES
  (:G1, :F), (:G1, :G), (:G1, :I);
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :F) = 'accepted', 'new group: creator accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :G) = 'accepted', 'new group: follower of the creator accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :I) = 'pending', 'new group: non-follower gets a pending invite');
SELECT FROM pg_temp.ok((SELECT is_accepted FROM conversations WHERE id = :G1), 'new group: conversation accepted');

-- The creator can't pick the status.
INSERT INTO conversations (id, is_group, title, initiated_by) VALUES (:G2, true, 'g2', :F);
INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES
  (:G2, :F, 'accepted'), (:G2, :H, 'accepted'), (:G2, :I, 'accepted');
SELECT FROM pg_temp.ok(
  pg_temp.status_of(:G2, :H) = 'pending' AND pg_temp.status_of(:G2, :I) = 'pending',
  'status given by the creator is ignored');

-- People who can't be messaged can't be added.
DO $$ BEGIN
  INSERT INTO conversation_participants (conversation_id, user_id)
    VALUES ('abababab-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a');
  RAISE EXCEPTION 'FAIL: added someone who allows nobody';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - allow_messages none: refused';
END $$;
DO $$ BEGIN
  INSERT INTO conversation_participants (conversation_id, user_id)
    VALUES ('abababab-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000b');
  RAISE EXCEPTION 'FAIL: added a followers-only user who does not follow the creator';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - allow_messages followers: refused when they do not follow the creator';
END $$;
DO $$ BEGIN
  INSERT INTO conversation_participants (conversation_id, user_id)
    VALUES ('abababab-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000c');
  RAISE EXCEPTION 'FAIL: added someone who blocked the creator';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - blocked: refused';
END $$;

-- Same for a 1:1.
INSERT INTO conversations (id, is_group, initiated_by)
  VALUES ('abababab-0000-0000-0000-000000000004', false, :F);
DO $$ BEGIN
  INSERT INTO conversation_participants (conversation_id, user_id) VALUES
    ('abababab-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000006'),
    ('abababab-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-00000000000b');
  RAISE EXCEPTION 'FAIL: 1:1 with a followers-only user who does not follow the creator';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - 1:1: allow_messages respected in the database';
END $$;

-- The creator can clean up a conversation with no participants...
DELETE FROM conversations WHERE id = 'abababab-0000-0000-0000-000000000004';
INSERT INTO conversations (id, is_group, initiated_by) VALUES (:EMPTY, true, :F);
DELETE FROM conversations WHERE id = :EMPTY;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM conversations WHERE id IN (:EMPTY, 'abababab-0000-0000-0000-000000000004')),
  'creator can delete an empty conversation');
-- ...but not one that has people in it.
DELETE FROM conversations WHERE id = :G1;
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM conversations WHERE id = :G1), 'creator cannot delete a group with members');

INSERT INTO messages (conversation_id, sender_id, content) VALUES (:G1, :F, 'welcome to g1');
INSERT INTO messages (conversation_id, sender_id, content) VALUES (:G2, :F, 'welcome to g2');
SELECT set_config('test.g1_msg', id::text, false) FROM messages WHERE content = 'welcome to g1' \g /dev/null

SELECT FROM pg_temp.ok(
  create_notification(:G, 'message', NULL, NULL, :G1) IS NOT NULL,
  'message notification to an accepted member');
DO $$ BEGIN
  PERFORM create_notification('aaaaaaaa-0000-0000-0000-000000000009', 'message', NULL, NULL,
                              'abababab-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'FAIL: message notification sent to a pending member';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - no message notification to a pending member';
END $$;

-- ---------------------------------------------------------------------------
-- A pending member (I in G1) sees only the invite
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', :I, false), set_config('request.jwt.claims', json_build_object('sub', :I, 'role', 'authenticated')::text, false) \g /dev/null

SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM conversations WHERE id = :G1), 'pending: conversation row (and its preview) hidden');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G1), 'pending: messages hidden');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :OLD1), 'pending (existing group): messages hidden');
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :I) = 'pending', 'pending: own participant row visible');
SELECT FROM pg_temp.ok(
  (SELECT initiated_by = :F AND title = 'g1' AND member_ids @> ARRAY[:F, :G]::uuid[]
     FROM get_my_group_requests() WHERE conversation_id = :G1),
  'pending: invite listed with creator, title and members');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 4 FROM get_my_group_requests()),
  'pending: all four invites listed (g1, g2, two existing)');

DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('abababab-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000009', 'sneaky');
  RAISE EXCEPTION 'FAIL: pending member sent a message';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - pending: cannot send';
END $$;

DO $$ BEGIN
  PERFORM report_message(current_setting('test.g1_msg')::uuid, 'spam', NULL);
  RAISE EXCEPTION 'FAIL: pending member reported a message';
EXCEPTION WHEN no_data_found THEN
  RAISE NOTICE 'ok - pending: cannot report (or see) group messages';
END $$;

-- Own row: can't move it into another conversation or touch others' rows.
DO $$ BEGIN
  UPDATE conversation_participants SET conversation_id = 'dddddddd-0000-0000-0000-000000000003'
   WHERE conversation_id = 'abababab-0000-0000-0000-000000000001'
     AND user_id = 'aaaaaaaa-0000-0000-0000-000000000009';
  RAISE EXCEPTION 'FAIL: moved own participant row into another conversation';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - cannot move own participant row to another conversation';
END $$;
UPDATE conversation_participants SET status = 'accepted'
 WHERE conversation_id = :G2 AND user_id = :H;
SELECT FROM pg_temp.ok(pg_temp.status_of(:G2, :H) = 'pending', 'cannot accept someone else''s invite');

-- Accept G1.
UPDATE conversation_participants SET status = 'accepted'
 WHERE conversation_id = :G1 AND user_id = :I;
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :I) = 'accepted', 'accept: own invite accepted');
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM conversations WHERE id = :G1), 'accept: conversation visible');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM messages WHERE conversation_id = :G1),
  'accept: earlier messages visible');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM get_my_group_requests() WHERE conversation_id = :G1), 'accept: invite gone');
INSERT INTO messages (conversation_id, sender_id, content) VALUES (:G1, :I, 'hi from iris');
SELECT FROM pg_temp.ok(true, 'accept: can send');

DO $$ BEGIN
  UPDATE conversation_participants SET status = 'pending'
   WHERE conversation_id = 'abababab-0000-0000-0000-000000000001'
     AND user_id = 'aaaaaaaa-0000-0000-0000-000000000009';
  RAISE EXCEPTION 'FAIL: accepted invite set back to pending';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - status can only go from pending to accepted';
END $$;

-- ---------------------------------------------------------------------------
-- Declining (H in G2) removes them from the group
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', :H, false), set_config('request.jwt.claims', json_build_object('sub', :H, 'role', 'authenticated')::text, false) \g /dev/null
DELETE FROM conversation_participants WHERE conversation_id = :G2 AND user_id = :H;

RESET ROLE;
SELECT FROM pg_temp.ok(pg_temp.status_of(:G2, :H) IS NULL, 'decline: removed from the group');
SELECT FROM pg_temp.ok(
  (SELECT is_accepted FROM conversations WHERE id = :G2),
  'decline: group stays accepted for the others');

-- ---------------------------------------------------------------------------
-- images_moderation
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :F, false), set_config('request.jwt.claims', json_build_object('sub', :F, 'role', 'authenticated')::text, false) \g /dev/null

INSERT INTO images_moderation (image_url, uploaded_by, reported_by, reason, risk_level)
  VALUES ('https://cdn.test/u.jpg', NULL, :F, 'Spam', 'medium');
SELECT FROM pg_temp.ok(true, 'images: user can file a pending report in their own name');

DO $$ BEGIN
  INSERT INTO images_moderation (image_url, uploaded_by, reported_by, reason, risk_level, status)
    VALUES ('https://cdn.test/x.jpg', 'aaaaaaaa-0000-0000-0000-000000000007', NULL, 'auto', 'high', 'pending');
  RAISE EXCEPTION 'FAIL: user wrote an automatic flag';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - images: users cannot write automatic flags';
END $$;
DO $$ BEGIN
  INSERT INTO images_moderation (image_url, reported_by, reason, status)
    VALUES ('https://cdn.test/x.jpg', 'aaaaaaaa-0000-0000-0000-000000000006', 'x', 'approved');
  RAISE EXCEPTION 'FAIL: user set a report status';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - images: users cannot set the status';
END $$;
DO $$ BEGIN
  INSERT INTO images_moderation (image_url, reported_by, reason, sightengine_data)
    VALUES ('https://cdn.test/x.jpg', 'aaaaaaaa-0000-0000-0000-000000000006', 'x', '{"fake": true}');
  RAISE EXCEPTION 'FAIL: user supplied Sightengine data';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - images: users cannot supply Sightengine data';
END $$;
DO $$ BEGIN
  INSERT INTO images_moderation (image_url, reported_by, reason)
    VALUES ('https://cdn.test/x.jpg', 'aaaaaaaa-0000-0000-0000-000000000007', 'x');
  RAISE EXCEPTION 'FAIL: user reported in someone else''s name';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - images: users cannot report in someone else''s name';
END $$;

RESET ROLE;
SET ROLE service_role;
INSERT INTO images_moderation (image_url, uploaded_by, reported_by, reason, risk_level, sightengine_data)
  VALUES ('https://cdn.test/avatar.jpg', :F, NULL, 'nudity', 'high', '{"nudity": 0.9}');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM images_moderation WHERE image_url LIKE 'https://cdn.test/%'),
  'images: service role writes automatic flags');

-- ---------------------------------------------------------------------------
-- A third run doesn't undo anyone's acceptance
-- ---------------------------------------------------------------------------
\i /work/migrations/003_group_requests.sql
SELECT FROM pg_temp.ok(pg_temp.status_of(:G1, :I) = 'accepted', 're-run: accepted invite stays accepted');
SELECT FROM pg_temp.ok(pg_temp.status_of(:OLD1, :I) = 'pending', 're-run: pending invite stays pending');
