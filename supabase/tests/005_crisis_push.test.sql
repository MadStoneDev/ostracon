-- Tests for supabase/migrations/005_crisis_push.sql. Run by scripts/test-db.sh
-- after 005 has been applied twice. Fixtures are created here as postgres,
-- with their own users, so earlier tests don't interfere.
-- Users: ada (A), ben (B), cy (C, site moderator).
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

\set A '''aaaaaaaa-0000-0000-0000-0000000000e1'''
\set B '''aaaaaaaa-0000-0000-0000-0000000000e2'''
\set C '''aaaaaaaa-0000-0000-0000-0000000000e3'''
\set F1 '''f5f5f5f5-0000-0000-0000-000000000001'''
\set K1 '''c5c5c5c5-0000-0000-0000-000000000001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'a5@test.local'), (:B, 'b5@test.local'), (:C, 'c5@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:A, 'ada5'), (:B, 'ben5'), (:C, 'cy5');
UPDATE public.profiles SET is_moderator = true WHERE id = :C;

INSERT INTO public.fragments (id, user_id, content, series_slug, series_title)
  VALUES (:F1, :A, '<p>chapter one</p>', 'night-train', 'Night Train');
INSERT INTO public.fragment_comments (id, fragment_id, user_id, content)
  VALUES (:K1, :F1, :B, '<p>a comment</p>');

-- ===========================================================================
-- 1. Blocked DM text retention
-- ===========================================================================
SET ROLE service_role;
INSERT INTO blocked_dm_attempts (sender_id, category, content, created_at) VALUES
  (:A, 'threat', 'old threat', now() - interval '91 days'),
  (:A, 'slur',   'old slur',   now() - interval '120 days'),
  (:A, 'threat', 'recent',     now() - interval '89 days'),
  (:B, 'slur',   'today',      now());

SELECT purge_blocked_dm_text() AS purged \gset
SELECT FROM pg_temp.ok(:purged = 2, 'purge: clears the two blocks older than 90 days');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM blocked_dm_attempts
    WHERE sender_id = :A AND content IS NULL AND content_purged_at IS NOT NULL),
  'purge: text gone and purge time stamped');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(category ORDER BY category) = ARRAY['slur', 'threat']
     FROM blocked_dm_attempts WHERE sender_id = :A AND content IS NULL),
  'purge: sender and category kept');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(created_at < now() - interval '90 days')
     FROM blocked_dm_attempts WHERE content IS NULL AND sender_id = :A),
  'purge: time kept');
SELECT FROM pg_temp.ok(
  (SELECT content = 'recent' FROM blocked_dm_attempts
    WHERE sender_id = :A AND created_at > now() - interval '90 days'),
  'purge: blocks under 90 days keep their text');
SELECT FROM pg_temp.ok(purge_blocked_dm_text() = 0, 'purge: a second run clears nothing');

DO $$ BEGIN
  PERFORM purge_blocked_dm_text(interval '1 hour');
  RAISE EXCEPTION 'FAIL: purged with a retention under a day';
EXCEPTION WHEN invalid_parameter_value THEN
  RAISE NOTICE 'ok - purge: retention under a day refused';
END $$;
RESET ROLE;

-- Purged blocks still list for staff (text NULL).
SET ROLE authenticated;
SELECT pg_temp.as_user(:C) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT open_count = 3 FROM get_repeat_blocked_dm_senders(3, interval '365 days')
    WHERE sender_id = :A),
  'purge: purged blocks still count for repeat senders');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM get_repeat_blocked_dm_senders(3, interval '365 days') g,
          jsonb_array_elements(g.attempts) e
    WHERE g.sender_id = :A AND e->'content' = 'null'::jsonb),
  'purge: purged attempts listed with null text');

SELECT pg_temp.as_user(:A) \g /dev/null
DO $$ BEGIN
  PERFORM purge_blocked_dm_text();
  RAISE EXCEPTION 'FAIL: a user ran the purge';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - purge: users cannot run it';
END $$;
RESET ROLE;

-- ===========================================================================
-- 2. posts_moderation.comment_id
-- ===========================================================================
SET ROLE service_role;
INSERT INTO posts_moderation (post_id, comment_id, reason, risk_level, status)
  VALUES (:F1, :K1, 'self_harm', 'critical', 'pending');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT comment_id = :K1 FROM posts_moderation WHERE post_id = :F1),
  'flags: a post flag can name a comment');
DELETE FROM fragment_comments WHERE id = :K1;
SELECT FROM pg_temp.ok(
  (SELECT comment_id IS NULL AND risk_level = 'critical'
     FROM posts_moderation WHERE post_id = :F1),
  'flags: deleting the comment keeps the flag');

-- ===========================================================================
-- 3. series_follows
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:B) \g /dev/null
INSERT INTO series_follows (user_id, author_id, series_slug) VALUES (:B, :A, 'night-train');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM series_follows WHERE user_id = :B),
  'series: a user can follow a story and see it');

DO $$ BEGIN
  INSERT INTO series_follows (user_id, author_id, series_slug)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000e3', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'night-train');
  RAISE EXCEPTION 'FAIL: followed a story for someone else';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - series: cannot follow for someone else';
END $$;

DO $$ BEGIN
  INSERT INTO series_follows (user_id, author_id, series_slug)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'Not A Slug');
  RAISE EXCEPTION 'FAIL: accepted a malformed slug';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - series: malformed slug refused';
END $$;

SELECT pg_temp.as_user(:A) \g /dev/null
DO $$ BEGIN
  INSERT INTO series_follows (user_id, author_id, series_slug)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'night-train');
  RAISE EXCEPTION 'FAIL: followed own story';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - series: cannot follow your own story';
END $$;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM series_follows),
  'series: others'' follows are hidden (even from the author)');
DELETE FROM series_follows WHERE user_id = :B;
SELECT pg_temp.as_user(:B) \g /dev/null
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM series_follows),
  'series: cannot remove someone else''s follow');
DELETE FROM series_follows WHERE user_id = :B;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM series_follows),
  'series: a user can unfollow');
INSERT INTO series_follows (user_id, author_id, series_slug) VALUES (:B, :A, 'night-train');
RESET ROLE;

-- ===========================================================================
-- 4. Push outbox and batching
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A) \g /dev/null
DO $$ BEGIN
  PERFORM 1 FROM push_outbox;
  RAISE EXCEPTION 'FAIL: a user read push_outbox';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - push: users cannot read the outbox';
END $$;
DO $$ BEGIN
  PERFORM claim_push_slot('aaaaaaaa-0000-0000-0000-0000000000e1');
  RAISE EXCEPTION 'FAIL: a user claimed a push slot';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - push: users cannot claim slots';
END $$;
DO $$ BEGIN
  PERFORM 1 FROM take_pending_pushes('aaaaaaaa-0000-0000-0000-0000000000e1');
  RAISE EXCEPTION 'FAIL: a user took pushes';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok - push: users cannot take pushes';
END $$;
RESET ROLE;

SET ROLE service_role;
SELECT FROM pg_temp.ok(claim_push_slot(:A), 'push: first push of a burst goes now');
SELECT FROM pg_temp.ok(NOT claim_push_slot(:A), 'push: a second within 60 seconds waits');
SELECT FROM pg_temp.ok(NOT claim_push_slot(:A), 'push: and a third');
SELECT FROM pg_temp.ok(claim_push_slot(:A, true), 'push: top priority has its own slot');
SELECT FROM pg_temp.ok(NOT claim_push_slot(:A, true), 'push: priority bursts are batched too');
SELECT FROM pg_temp.ok(claim_push_slot(:B), 'push: slots are per user');
UPDATE push_delivery_state SET last_sent_at = now() - interval '61 seconds' WHERE user_id = :A;
SELECT FROM pg_temp.ok(claim_push_slot(:A), 'push: the slot frees after 60 seconds');

INSERT INTO push_outbox (user_id, category, title, url, dedupe_key) VALUES
  (:B, 'chapter', 'New chapter', '/post/x', 'chapter:1');
INSERT INTO push_outbox (user_id, category, title, url, dedupe_key) VALUES
  (:B, 'chapter', 'New chapter', '/post/x', 'chapter:1')
  ON CONFLICT DO NOTHING;
INSERT INTO push_outbox (user_id, category, title, url) VALUES
  (:B, 'message', 'New message', '/messages/x'),
  (:B, 'message', 'New message', '/messages/x');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 3 FROM push_outbox WHERE user_id = :B),
  'push: the same event is queued once');

DO $$ BEGIN
  INSERT INTO push_outbox (user_id, category, title, url)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000e2', 'message', 'x', 'https://evil.test/');
  RAISE EXCEPTION 'FAIL: queued an off-site URL';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - push: only on-site URLs';
END $$;
DO $$ BEGIN
  INSERT INTO push_outbox (user_id, category, title, url)
    VALUES ('aaaaaaaa-0000-0000-0000-0000000000e2', 'like', 'x', '/');
  RAISE EXCEPTION 'FAIL: queued an unknown category';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok - push: unknown category refused';
END $$;

SELECT FROM pg_temp.ok(
  (SELECT count(*) = 3 FROM take_pending_pushes(:B)),
  'push: take returns every waiting push');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM push_outbox WHERE user_id = :B AND sent_at IS NULL),
  'push: taken pushes are marked sent');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM take_pending_pushes(:B)),
  'push: a second take sends nothing again');
RESET ROLE;

DELETE FROM auth.users WHERE id = :B;
DELETE FROM profiles WHERE id = :B;
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM push_outbox WHERE user_id = :B)
    AND (SELECT count(*) = 0 FROM push_delivery_state WHERE user_id = :B)
    AND (SELECT count(*) = 0 FROM series_follows WHERE user_id = :B),
  'push: a deleted account''s pushes, state and follows go too');

-- ===========================================================================
-- A third run changes nothing
-- ===========================================================================
\i /work/migrations/005_crisis_push.sql
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 2 FROM blocked_dm_attempts WHERE sender_id = :A AND content IS NULL)
    AND (SELECT count(*) = 1 FROM posts_moderation WHERE post_id = :F1)
    AND (SELECT count(*) = 1 FROM push_delivery_state WHERE user_id = :A),
  're-run: data kept');
