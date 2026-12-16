-- Tests for supabase/migrations/028_scheduled_quote_unpublished.sql. Run by
-- scripts/test-db.sh after 028 has been applied twice.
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

CREATE FUNCTION pg_temp.fails(sql text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

-- A wrote a scheduled quote post Q of B's post P; P went away, so the job
-- moved Q back to A's drafts and told A.
\set A '''aaaaaaaa-0000-0000-0000-000000028001'''
\set B '''aaaaaaaa-0000-0000-0000-000000028002'''
\set P '''f8f8f8f8-0000-0000-0000-000000028001'''
\set Q '''f8f8f8f8-0000-0000-0000-000000028002'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada28@test.local'), (:B, 'ben28@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada28'), (:B, 'ben28');

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_constraint WHERE conname = 'notifications_type_check') = 1
  AND (SELECT count(*) FROM pg_constraint WHERE conname = 'push_outbox_category_check') = 1,
  'schema: one check each (running the migration twice adds nothing)');

-- Every type and category allowed before is still allowed.
SELECT FROM pg_temp.ok(
  pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'notifications_type_check'))
    ~ 'quote' AND
  pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'notifications_type_check'))
    ~ 'moderation_action' AND
  pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'push_outbox_category_check'))
    ~ 'reaction',
  'schema: earlier notification types and push categories kept');

-- ---------------------------------------------------------------------------
-- The job's writes (service role, as the cron)
-- ---------------------------------------------------------------------------
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P, :B, '<p>original</p>', now() - interval '1 day');
INSERT INTO fragments (id, user_id, content, published_at, quote_of, created_at)
  VALUES (:Q, :A, '<p>quote</p>', now() + interval '2 minutes', :P, now() - interval '2 days');
UPDATE fragments SET deleted_at = now() WHERE id = :P;

-- Back to drafts: no quote check runs (quote_of doesn't change).
UPDATE fragments SET is_draft = true, published_at = NULL WHERE id = :Q;
SELECT FROM pg_temp.ok(
  (SELECT is_draft AND published_at IS NULL AND quote_of = :P FROM fragments WHERE id = :Q),
  'job: the post goes back to drafts, keeping its quote');

INSERT INTO notifications (user_id, type, fragment_id) VALUES (:A, 'scheduled_unpublished', :Q);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE user_id = :A AND type = 'scheduled_unpublished') = 1,
  'job: a scheduled_unpublished notification can be written');

INSERT INTO push_outbox (user_id, category, title, body, url, dedupe_key)
  VALUES (:A, 'post_status', 'Scheduled post not published',
          'Your scheduled post wasn''t published because the post it quotes is no longer available',
          '/post/f8f8f8f8-0000-0000-0000-000000028002/edit', 'unpublished:f8f8f8f8-0000-0000-0000-000000028002');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM push_outbox WHERE user_id = :A AND category = 'post_status') = 1,
  'job: a post_status push can be queued');

SELECT FROM pg_temp.ok(
  pg_temp.fails($$INSERT INTO notifications (user_id, type) VALUES ('aaaaaaaa-0000-0000-0000-000000028001', 'made_up')$$) = '23514'
  AND pg_temp.fails($$INSERT INTO push_outbox (user_id, category, title) VALUES ('aaaaaaaa-0000-0000-0000-000000028001', 'made_up', 'x')$$) = '23514',
  'schema: other types and categories are still refused');

-- ---------------------------------------------------------------------------
-- The writer reads it; nobody else does, and nobody can send it
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE type = 'scheduled_unpublished') = 1,
  'rls: the writer sees their notification');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE type = 'scheduled_unpublished') = 0,
  'rls: nobody else does');
SELECT FROM pg_temp.ok(
  pg_temp.fails($$INSERT INTO notifications (user_id, type, fragment_id)
    VALUES ('aaaaaaaa-0000-0000-0000-000000028001', 'scheduled_unpublished', 'f8f8f8f8-0000-0000-0000-000000028002')$$) IS NOT NULL,
  'rls: a signed-in client can''t send one');
RESET ROLE;
