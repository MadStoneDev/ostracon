-- Tests for supabase/migrations/004_terms_acceptance.sql. Run by
-- scripts/test-db.sh after 004 has been applied twice. Fixtures are created
-- here as postgres, with their own users, so earlier tests don't interfere.
-- Users: nora (N, a member), owen (O, a member), pia (P, pending invite),
-- quinn (Q, not a member), sam (S, site moderator).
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

\set N '''aaaaaaaa-0000-0000-0000-0000000000d1'''
\set O '''aaaaaaaa-0000-0000-0000-0000000000d2'''
\set P '''aaaaaaaa-0000-0000-0000-0000000000d3'''
\set Q '''aaaaaaaa-0000-0000-0000-0000000000d4'''
\set S '''aaaaaaaa-0000-0000-0000-0000000000d5'''
\set C1 '''cdcdcdcd-0000-0000-0000-000000000001'''
\set C2 '''cdcdcdcd-0000-0000-0000-000000000002'''
\set M1 '''dededede-0000-0000-0000-000000000001'''
\set M2 '''dededede-0000-0000-0000-000000000002'''
\set M3 '''dededede-0000-0000-0000-000000000003'''
\set MIMG '''dededede-0000-0000-0000-000000000004'''
\set IMG '''https://cdn.test/ostracon-images/photos/x/bad.jpg'''
\set OTHER_IMG '''https://cdn.test/ostracon-images/photos/x/fine.jpg'''

INSERT INTO auth.users (id, email) VALUES
  (:N, 'n@test.local'), (:O, 'o@test.local'), (:P, 'p@test.local'),
  (:Q, 'q@test.local'), (:S, 's@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:N, 'nora'), (:O, 'owen'), (:P, 'pia'), (:Q, 'quinn'), (:S, 'sam');
UPDATE public.profiles SET is_moderator = true WHERE id = :S;

-- C1: a group with N and O accepted and P pending. C2: a 1:1 between O and Q.
INSERT INTO public.conversations (id, is_group, is_accepted, initiated_by) VALUES
  (:C1, true, true, :N), (:C2, false, true, :O);
INSERT INTO public.conversation_participants (conversation_id, user_id, status) VALUES
  (:C1, :N, 'accepted'), (:C1, :O, 'accepted'), (:C1, :P, 'pending'),
  (:C2, :O, 'accepted'), (:C2, :Q, 'accepted');
INSERT INTO public.messages (id, conversation_id, sender_id, content) VALUES
  (:M1, :C1, :N, 'hello group'),
  (:M2, :C2, :O, 'hello q'),
  (:M3, :C1, :O, 'deleted later');
UPDATE public.messages SET is_deleted = true WHERE id = :M3;

-- ===========================================================================
-- 1. Terms acceptance
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:N) \g /dev/null

SELECT accept_terms('2026-12-08', '2026-12-08') AS first_at \gset
SELECT FROM pg_temp.ok(:'first_at' IS NOT NULL, 'terms: accept_terms records an acceptance');
SELECT FROM pg_temp.ok(
  accept_terms('2026-12-08', '2026-12-08') = :'first_at'::timestamptz,
  'terms: accepting again keeps the first time');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM terms_acceptances WHERE user_id = :N),
  'terms: one row per version');
SELECT FROM pg_temp.ok(
  (SELECT terms_version = '2026-12-08' AND privacy_version = '2026-12-08'
     FROM terms_acceptances WHERE user_id = :N),
  'terms: user can read their own acceptance with both versions');

DO $$ BEGIN
  PERFORM accept_terms('latest', '2026-12-08');
  RAISE EXCEPTION 'FAIL: accepted a malformed version';
EXCEPTION WHEN invalid_parameter_value THEN
  RAISE NOTICE 'ok - terms: malformed version refused';
END $$;

DO $$ BEGIN
  INSERT INTO terms_acceptances (user_id, terms_version, privacy_version, accepted_at)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000d1', '2027-01-01', '2027-01-01', now() - interval '1 year');
  RAISE EXCEPTION 'FAIL: user inserted an acceptance directly';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - terms: no direct inserts (no back-dating)';
END $$;

DO $$ BEGIN
  UPDATE terms_acceptances SET accepted_at = now() - interval '1 year';
  RAISE EXCEPTION 'FAIL: user updated an acceptance';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - terms: acceptances cannot be changed';
END $$;

SELECT pg_temp.as_user(:O) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM terms_acceptances WHERE user_id = :N),
  'terms: other users cannot see an acceptance');

SELECT pg_temp.as_user(:S) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM terms_acceptances WHERE user_id = :N),
  'terms: staff can see acceptances');
RESET ROLE;

SET ROLE anon;
DO $$ BEGIN
  PERFORM accept_terms('2026-12-08', '2026-12-08');
  RAISE EXCEPTION 'FAIL: anon accepted terms';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - terms: anon cannot accept';
END $$;
RESET ROLE;

-- ===========================================================================
-- 2. Blocked DM log
-- ===========================================================================
-- O: 3 blocks in 2 hours (flagged). Q: 4 blocks, never 3 inside 24 hours
-- (not flagged). P: 3 blocks within an hour, three days ago (still flagged:
-- unreviewed). N: 2 blocks (not flagged).
SET ROLE service_role;
INSERT INTO blocked_dm_attempts (sender_id, conversation_id, category, content, created_at) VALUES
  (:O, :C1, 'threat', 'o1', now() - interval '2 hours'),
  (:O, :C1, 'slur',   'o2', now() - interval '1 hour'),
  (:O, NULL, 'threat', 'o3', now()),
  (:Q, :C2, 'slur', 'q1', now() - interval '60 hours'),
  (:Q, :C2, 'slur', 'q2', now() - interval '59 hours'),
  (:Q, :C2, 'slur', 'q3', now() - interval '30 hours'),
  (:Q, :C2, 'slur', 'q4', now() - interval '29 hours'),
  (:P, NULL, 'threat', 'p1', now() - interval '72 hours'),
  (:P, NULL, 'threat', 'p2', now() - interval '71 hours 30 minutes'),
  (:P, NULL, 'threat', 'p3', now() - interval '71 hours'),
  (:N, :C1, 'slur', 'n1', now()),
  (:N, :C1, 'slur', 'n2', now());
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:N) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM blocked_dm_attempts),
  'blocked DMs: users cannot read the log, not even their own');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM get_repeat_blocked_dm_senders()),
  'blocked DMs: users get no repeat senders');
DO $$ BEGIN
  INSERT INTO blocked_dm_attempts (sender_id, category, content)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000d2', 'slur', 'framed');
  RAISE EXCEPTION 'FAIL: user wrote to the blocked DM log';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - blocked DMs: users cannot write the log';
END $$;
DO $$ BEGIN
  PERFORM review_blocked_dms('aaaaaaaa-0000-0000-0000-0000000000d2');
  RAISE EXCEPTION 'FAIL: user reviewed blocked DMs';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - blocked DMs: users cannot review';
END $$;

SELECT pg_temp.as_user(:S) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 12 FROM blocked_dm_attempts),
  'blocked DMs: staff can read the log, text included');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username ORDER BY username) = ARRAY['owen', 'pia']
     FROM get_repeat_blocked_dm_senders()),
  'blocked DMs: 3+ in 24 hours are listed (and stay listed until reviewed); 4 spread out and 2 are not');
SELECT FROM pg_temp.ok(
  (SELECT open_count = 3 AND peak_in_window = 3 AND jsonb_array_length(attempts) = 3
          AND attempts -> 0 ->> 'content' = 'o3'
     FROM get_repeat_blocked_dm_senders() WHERE username = 'owen'),
  'blocked DMs: a listed sender comes with their messages, newest first');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM get_repeat_blocked_dm_senders(4, interval '48 hours') WHERE username = 'quinn')
    AND (SELECT count(*) = 0 FROM get_repeat_blocked_dm_senders(4) WHERE username = 'quinn'),
  'blocked DMs: threshold and window are parameters');
SELECT FROM pg_temp.ok(review_blocked_dms(:O) = 3, 'blocked DMs: staff review marks the sender''s blocks');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username) = ARRAY['pia'] FROM get_repeat_blocked_dm_senders()),
  'blocked DMs: a reviewed sender leaves the queue');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 3 FROM blocked_dm_attempts WHERE sender_id = :O AND reviewed_by = :S),
  'blocked DMs: reviewed rows are kept, with the reviewer');
RESET ROLE;

-- A new block after review counts from scratch.
SET ROLE service_role;
INSERT INTO blocked_dm_attempts (sender_id, category, content) VALUES (:O, 'slur', 'o4');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:S) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM get_repeat_blocked_dm_senders() WHERE username = 'owen'),
  'blocked DMs: one new block after review does not relist');
RESET ROLE;

-- ===========================================================================
-- 3. Removing a flagged image
-- ===========================================================================
UPDATE public.profiles SET avatar_url = :IMG, cover_url = :OTHER_IMG WHERE id = :Q;
INSERT INTO public.profile_photos (user_id, photo_url) VALUES (:Q, :IMG), (:Q, :OTHER_IMG);
INSERT INTO public.messages (id, conversation_id, sender_id, content, message_type, media_url) VALUES
  (:MIMG, :C2, :Q, NULL, 'image', :IMG);
INSERT INTO public.images_moderation (id, image_url, uploaded_by, reason, risk_level, status) VALUES
  ('efefefef-0000-0000-0000-000000000001', :IMG, :Q, 'nudity', 'high', 'pending'),
  ('efefefef-0000-0000-0000-000000000002', :IMG, :Q, 'nudity', 'high', 'pending'),
  ('efefefef-0000-0000-0000-000000000003', :OTHER_IMG, :Q, 'nudity', 'low', 'pending');

SET ROLE authenticated;
SELECT pg_temp.as_user(:S) \g /dev/null
DO $$ BEGIN
  PERFORM remove_flagged_image('aaaaaaaa-0000-0000-0000-0000000000d5', 'efefefef-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'FAIL: a user session called remove_flagged_image';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - images: remove_flagged_image is service role only';
END $$;
RESET ROLE;

SET ROLE service_role;
SELECT remove_flagged_image(:S, 'efefefef-0000-0000-0000-000000000001', 'explicit') AS removed \gset
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT avatar_url IS NULL AND cover_url = :OTHER_IMG FROM profiles WHERE id = :Q),
  'images: avatar using the image cleared, other images kept');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(photo_url) = ARRAY[:OTHER_IMG] FROM profile_photos WHERE user_id = :Q),
  'images: profile photo record deleted');
SELECT FROM pg_temp.ok(
  (SELECT is_deleted AND media_url IS NULL FROM messages WHERE id = :MIMG),
  'images: DM attachment removed');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM images_moderation
    WHERE image_url = :IMG AND status = 'rejected' AND resolved_by = :S),
  'images: every pending flag for the image closed');
SELECT FROM pg_temp.ok(
  (SELECT status = 'pending' FROM images_moderation WHERE id = 'efefefef-0000-0000-0000-000000000003'),
  'images: flags for other images untouched');
SELECT FROM pg_temp.ok(
  (SELECT actor_id = :S AND reason = 'explicit'
          AND metadata ->> 'image_url' = :IMG
          AND (metadata ->> 'profile_photos_deleted')::int = 1
          AND (metadata ->> 'messages_removed')::int = 1
     FROM moderation_audit_log
    WHERE action = 'image.remove' AND target_id = 'efefefef-0000-0000-0000-000000000001'),
  'images: removal written to moderation_audit_log');
SELECT FROM pg_temp.ok((:'removed'::jsonb ->> 'avatars_cleared')::int = 1, 'images: returns what was cleared');

-- ===========================================================================
-- 4. Message reactions
-- ===========================================================================
SET ROLE authenticated;

SELECT pg_temp.as_user(:O) \g /dev/null
INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (:M1, :O, '["👍"]'::jsonb);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM message_reactions WHERE message_id = :M1 AND user_id = :O),
  'reactions: accepted member can react');
UPDATE message_reactions SET emojis = '["👍", "🎉"]'::jsonb WHERE message_id = :M1 AND user_id = :O;
SELECT FROM pg_temp.ok(
  (SELECT emojis = '["👍", "🎉"]'::jsonb FROM message_reactions WHERE message_id = :M1 AND user_id = :O),
  'reactions: accepted member can change their reaction');

DO $$ BEGIN
  INSERT INTO message_reactions (message_id, user_id, emojis)
    VALUES ('dededede-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000d2', '["👍"]'::jsonb);
  RAISE EXCEPTION 'FAIL: reacted to a deleted message';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - reactions: deleted messages refused';
END $$;

SELECT pg_temp.as_user(:P) \g /dev/null
DO $$ BEGIN
  INSERT INTO message_reactions (message_id, user_id, emojis)
    VALUES ('dededede-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000d3', '["👍"]'::jsonb);
  RAISE EXCEPTION 'FAIL: pending member reacted';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - reactions: pending invitee refused';
END $$;

SELECT pg_temp.as_user(:Q) \g /dev/null
DO $$ BEGIN
  INSERT INTO message_reactions (message_id, user_id, emojis)
    VALUES ('dededede-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000d4', '["👍"]'::jsonb);
  RAISE EXCEPTION 'FAIL: outsider reacted';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - reactions: non-member refused';
END $$;

-- Q reacts in their own 1:1, then tries to move the reaction into C1.
INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (:M2, :Q, '["❤️"]'::jsonb);
DO $$ BEGIN
  UPDATE message_reactions SET message_id = 'dededede-0000-0000-0000-000000000001'
   WHERE message_id = 'dededede-0000-0000-0000-000000000002'
     AND user_id = 'aaaaaaaa-0000-0000-0000-0000000000d4';
  RAISE EXCEPTION 'FAIL: moved a reaction into a conversation the user is not in';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - reactions: cannot be moved to another conversation''s message';
END $$;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM message_reactions WHERE message_id = :M2),
  'reactions: own reaction in own conversation kept');

DELETE FROM message_reactions WHERE message_id = :M2 AND user_id = :Q;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM message_reactions WHERE message_id = :M2),
  'reactions: user can remove their own reaction');
RESET ROLE;

-- ===========================================================================
-- A third run changes nothing
-- ===========================================================================
\i /work/migrations/004_terms_acceptance.sql
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM terms_acceptances WHERE user_id = :N)
    AND (SELECT count(*) = 13 FROM blocked_dm_attempts),
  're-run: data kept');
