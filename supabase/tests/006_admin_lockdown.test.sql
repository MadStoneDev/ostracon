-- Tests for supabase/migrations/006_admin_lockdown.sql. Run by
-- scripts/test-db.sh after 006 has been applied twice. Fixtures are created
-- here as postgres, with their own users, so earlier tests don't interfere.
-- Users: ada (A, member), ben (B, member), cy (C, site moderator).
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

-- Runs sql as the current role; true if it was refused for lack of privilege
-- (or by RLS), false if it went through.
CREATE FUNCTION pg_temp.refused(sql text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN true;
END $$;

\set A '''aaaaaaaa-0000-0000-0000-0000000000f1'''
\set B '''aaaaaaaa-0000-0000-0000-0000000000f2'''
\set C '''aaaaaaaa-0000-0000-0000-0000000000f3'''
\set F1 '''f6f6f6f6-0000-0000-0000-000000000001'''
\set K1 '''c6c6c6c6-0000-0000-0000-000000000001'''
\set V1 '''d6d6d6d6-0000-0000-0000-000000000001'''
\set M1 '''e6e6e6e6-0000-0000-0000-000000000001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada6@test.local'), (:B, 'ben6@test.local'), (:C, 'cy6@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada6'), (:B, 'ben6'), (:C, 'cy6');
UPDATE public.profiles SET is_moderator = true WHERE id = :C;

INSERT INTO public.fragments (id, user_id, content) VALUES (:F1, :A, '<p>hello</p>');
INSERT INTO public.fragment_comments (id, fragment_id, user_id, content)
  VALUES (:K1, :F1, :B, '<p>a comment</p>');
INSERT INTO public.conversations (id, initiated_by, is_accepted) VALUES (:V1, :A, true);
INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (:V1, :A), (:V1, :B);
INSERT INTO public.messages (id, conversation_id, sender_id, content)
  VALUES (:M1, :V1, :A, 'hi');

-- ===========================================================================
-- 1. Moderation and report tables: no user writes, staff included
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);

SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO posts_moderation (post_id, reported_by, reason, risk_level) VALUES (%L, %L, 'x', 'critical')$q$,
  :F1, :A)), 'posts_moderation: member insert refused (critical self-flag)');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO images_moderation (image_url, reported_by, reason) VALUES ('https://x/y.png', %L, 'x')$q$,
  :A)), 'images_moderation: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO profiles_moderation (reported_user_id, reported_by, reason) VALUES (%L, %L, 'x')$q$,
  :B, :A)), 'profiles_moderation: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO fragment_flags (reporter_id, fragment_id, reason) VALUES (%L, %L, 'spam')$q$,
  :A, :F1)), 'fragment_flags: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO user_reports (reporter_id, reported_user_id, reason) VALUES (%L, %L, 'x')$q$,
  :A, :B)), 'user_reports: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO message_reports (conversation_id, reporter_id, reason) VALUES (%L, %L, 'x')$q$,
  :V1, :A)), 'message_reports: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO moderation_audit_log (actor_id, action) VALUES (%L, 'x')$q$,
  :A)), 'moderation_audit_log: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO blocked_dm_attempts (sender_id, category, content) VALUES (%L, 'slur', 'x')$q$,
  :A)), 'blocked_dm_attempts: member insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO user_warnings (user_id, reason) VALUES (%L, 'x')$q$,
  :B)), 'user_warnings: member insert refused');

-- Staff can read but not write.
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO moderation_audit_log (actor_id, action) VALUES (%L, 'x')$q$,
  :C)), 'moderation_audit_log: moderator insert refused (service role only)');
SELECT FROM pg_temp.ok(pg_temp.refused(
  $q$UPDATE posts_moderation SET status = 'resolved'$q$),
  'posts_moderation: moderator update refused');
SELECT FROM pg_temp.ok(pg_temp.refused(
  $q$DELETE FROM fragment_flags$q$),
  'fragment_flags: moderator delete refused');
SELECT FROM pg_temp.ok(pg_temp.refused(
  $q$UPDATE message_reports SET status = 'resolved'$q$),
  'message_reports: moderator update refused');
SELECT FROM pg_temp.ok(
  NOT pg_temp.refused($q$SELECT count(*) FROM posts_moderation$q$)
  AND NOT pg_temp.refused($q$SELECT count(*) FROM moderation_audit_log$q$),
  'staff can still read the queue and audit log');
RESET ROLE;

-- Anonymous: nothing.
SET ROLE anon;
SELECT FROM pg_temp.ok(pg_temp.refused($q$SELECT count(*) FROM posts_moderation$q$),
  'anon: cannot read posts_moderation');
RESET ROLE;

-- ===========================================================================
-- 2. Posts, comments, messages: no direct insert/update
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO fragments (user_id, content) VALUES (%L, '<p style="x">raw</p>')$q$, :A)),
  'fragments: direct insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$UPDATE fragments SET content = 'edited' WHERE id = %L$q$, :F1)),
  'fragments: direct update of own post refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO fragment_comments (fragment_id, user_id, content) VALUES (%L, %L, 'raw')$q$, :F1, :A)),
  'fragment_comments: direct insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$INSERT INTO messages (conversation_id, sender_id, content) VALUES (%L, %L, 'raw')$q$, :V1, :A)),
  'messages: direct insert refused');
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$UPDATE messages SET is_deleted = true WHERE id = %L$q$, :M1)),
  'messages: direct update refused');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM fragments WHERE id = :F1),
  'fragments: owner can still read');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(pg_temp.refused(format(
  $q$UPDATE fragment_comments SET content = 'edited' WHERE id = %L$q$, :K1)),
  'fragment_comments: direct update of own comment refused');
-- Owners can still delete their own comment directly.
DELETE FROM fragment_comments WHERE id = :K1;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM fragment_comments WHERE id = :K1),
  'fragment_comments: owner delete still allowed');

-- The service role writes (as the server endpoints do).
SET ROLE service_role;
INSERT INTO fragment_comments (id, fragment_id, user_id, content)
  VALUES (:K1, :F1, :B, '<p>via server</p>');
UPDATE fragments SET content = '<p>edited via server</p>' WHERE id = :F1;
UPDATE messages SET is_deleted = true WHERE id = :M1;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT content = '<p>edited via server</p>' FROM fragments WHERE id = :F1)
  AND (SELECT is_deleted FROM messages WHERE id = :M1),
  'service role: insert and update work');

-- Block trigger still applies to service-role inserts.
INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (:B, :A);
SET ROLE service_role;
DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('d6d6d6d6-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000f1', 'blocked?');
  RAISE EXCEPTION 'FAIL: message sent past a block';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  RAISE NOTICE 'ok - block trigger applies to server-written messages';
END $$;
RESET ROLE;
DELETE FROM blocked_users WHERE blocker_id = :B AND blocked_id = :A;

-- Rate backstop: 30 per sender per minute, now for the service role too.
SET ROLE service_role;
INSERT INTO messages (conversation_id, sender_id, content)
  SELECT :V1, :B, 'm' || g FROM generate_series(1, 30) g;
DO $$ BEGIN
  INSERT INTO messages (conversation_id, sender_id, content)
    VALUES ('d6d6d6d6-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000f2', 'one too many');
  RAISE EXCEPTION 'FAIL: 31st message in a minute accepted';
EXCEPTION WHEN program_limit_exceeded THEN
  RAISE NOTICE 'ok - rate backstop: 31st message refused for the service role';
END $$;
-- Other senders are unaffected.
INSERT INTO messages (conversation_id, sender_id, content) VALUES (:V1, :A, 'still fine');
RESET ROLE;
SELECT FROM pg_temp.ok(true, 'rate backstop: other senders unaffected');

-- ===========================================================================
-- 3. Report status
-- ===========================================================================
SET ROLE service_role;
INSERT INTO fragment_flags (reporter_id, fragment_id, reason) VALUES (:B, :F1, 'spam');
INSERT INTO user_reports (reporter_id, reported_user_id, reason) VALUES (:B, :A, 'x');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT status = 'pending' FROM fragment_flags WHERE reporter_id = :B AND fragment_id = :F1)
  AND (SELECT status = 'pending' FROM user_reports WHERE reporter_id = :B AND reported_user_id = :A),
  'new flags and user reports start pending');
SET ROLE service_role;
DO $$ BEGIN
  UPDATE fragment_flags SET status = 'bogus';
  RAISE EXCEPTION 'FAIL: bad status accepted';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - fragment_flags: status is checked';
END $$;
UPDATE profiles_moderation SET status = 'resolved' WHERE false;
INSERT INTO profiles_moderation (reported_user_id, reported_by, reason, status)
  VALUES (:A, :B, 'x', 'resolved');
RESET ROLE;
SELECT FROM pg_temp.ok(true, 'profiles_moderation: accepts resolved');

-- ===========================================================================
-- 4. Timed suspensions
-- ===========================================================================
SET ROLE service_role;
SELECT set_account_status(:C, :B, 'suspended', 'test', NULL, '{}'::jsonb, now() + interval '3 days');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT account_status = 'suspended' AND suspended_until > now() + interval '2 days'
     FROM profiles WHERE id = :B),
  'set_account_status: suspends with an end time');
SELECT FROM pg_temp.ok(
  (SELECT metadata ? 'suspended_until' FROM moderation_audit_log
    WHERE target_id = :B AND action = 'user.suspended' ORDER BY created_at DESC LIMIT 1),
  'set_account_status: audit row records the end time');

SET ROLE service_role;
DO $$ BEGIN
  PERFORM set_account_status('aaaaaaaa-0000-0000-0000-0000000000f3', 'aaaaaaaa-0000-0000-0000-0000000000f2',
    'banned', NULL, NULL, '{}'::jsonb, now() + interval '1 day');
  RAISE EXCEPTION 'FAIL: ban with an end time accepted';
EXCEPTION WHEN invalid_parameter_value THEN
  RAISE NOTICE 'ok - set_account_status: only suspensions take an end time';
END $$;
-- Old-style call (no p_until) still works.
SELECT set_account_status(:C, :A, 'active', NULL, NULL);
RESET ROLE;

-- Users can't change their own suspension.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
DO $$ BEGIN
  UPDATE profiles SET suspended_until = NULL WHERE id = 'aaaaaaaa-0000-0000-0000-0000000000f2';
  RAISE EXCEPTION 'FAIL: user cleared their own suspension';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - users cannot change suspended_until';
END $$;
SELECT FROM pg_temp.ok(pg_temp.refused(
  $q$SELECT set_account_status('aaaaaaaa-0000-0000-0000-0000000000f2', 'aaaaaaaa-0000-0000-0000-0000000000f2', 'active')$q$),
  'set_account_status: not callable by users');
RESET ROLE;

-- Expire it and lift.
UPDATE profiles SET suspended_until = now() - interval '1 minute' WHERE id = :B;
SET ROLE service_role;
SELECT lift_expired_suspensions() AS lifted \gset
RESET ROLE;
SELECT FROM pg_temp.ok(:lifted >= 1, 'lift_expired_suspensions: lifts the expired one');
SELECT FROM pg_temp.ok(
  (SELECT account_status = 'active' AND suspended_until IS NULL FROM profiles WHERE id = :B),
  'lift_expired_suspensions: account active again');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM moderation_audit_log WHERE target_id = :B AND action = 'user.suspension_expired'),
  'lift_expired_suspensions: audited');
SET ROLE service_role;
SELECT FROM pg_temp.ok(lift_expired_suspensions() = 0, 'lift_expired_suspensions: second run lifts nothing');
RESET ROLE;

-- ===========================================================================
-- 5. Warnings: users see their own only
-- ===========================================================================
SET ROLE service_role;
INSERT INTO user_warnings (user_id, issued_by, reason) VALUES (:A, :C, 'Be kind');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM user_warnings), 'warnings: user sees own');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM user_warnings), 'warnings: others hidden');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) >= 1 FROM user_warnings), 'warnings: staff see all');
RESET ROLE;

-- ===========================================================================
-- 6. Activity and stats
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT touch_activity();
SELECT touch_activity();
SELECT FROM pg_temp.ok(pg_temp.refused($q$SELECT count(*) FROM user_activity_days$q$),
  'activity: users cannot read the activity table');
SELECT FROM pg_temp.ok(pg_temp.refused($q$SELECT admin_headline_stats()$q$),
  'stats: not callable by users');
SELECT FROM pg_temp.ok(pg_temp.refused($q$SELECT * FROM admin_find_users_by_email('test')$q$),
  'email lookup: not callable by users');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM user_activity_days WHERE user_id = :A),
  'activity: one row per user per day');

-- A resolved report 30 minutes after it was opened.
SET ROLE service_role;
INSERT INTO posts_moderation (post_id, reason, risk_level, status, created_at, resolved_at)
  VALUES (:F1, 'stats', 'low', 'resolved', now() - interval '40 minutes', now() - interval '10 minutes');
SELECT admin_headline_stats() AS stats \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (:'stats'::jsonb -> 'today' ->> 'active_users')::int >= 1
  AND (:'stats'::jsonb -> 'month' ->> 'signups')::int >= 3
  AND (:'stats'::jsonb -> 'today' ->> 'median_minutes_to_resolve') IS NOT NULL
  AND (:'stats'::jsonb ->> 'open_reports')::int >= 1
  AND (:'stats'::jsonb -> 'week' ->> 'days')::int = 7,
  'stats: today/week/month with actives, sign-ups, open reports and time to resolve');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM admin_find_users_by_email('ada6@test')),
  'email lookup: finds by part of the address');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM admin_find_users_by_email('%')),
  'email lookup: wildcards are literal and short queries return nothing');
RESET ROLE;

-- ===========================================================================
-- 7. Staff alert dedupe
-- ===========================================================================
SET ROLE service_role;
INSERT INTO staff_alerts (dedupe_key, title) VALUES ('t:1', 'x');
DO $$ BEGIN
  INSERT INTO staff_alerts (dedupe_key, title) VALUES ('t:1', 'x');
  RAISE EXCEPTION 'FAIL: duplicate alert accepted';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'ok - staff_alerts: one email per key';
END $$;
RESET ROLE;

SELECT FROM pg_temp.ok(true, '006 tests complete');
