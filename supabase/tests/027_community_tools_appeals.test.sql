-- Tests for supabase/migrations/027_community_tools_appeals.sql. Run by
-- scripts/test-db.sh after 027 has been applied twice.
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

-- A owns community K and writes post P. B is a stranger.
\set A '''aaaaaaaa-0000-0000-0000-000000027001'''
\set B '''aaaaaaaa-0000-0000-0000-000000027002'''
\set K '''c0c0c0c0-0000-0000-0000-000000027001'''
\set K2 '''c0c0c0c0-0000-0000-0000-000000027002'''
\set P '''f7f7f7f7-0000-0000-0000-000000027001'''
\set FR '''e7e7e7e7-0000-0000-0000-000000027001'''
\set UR '''e7e7e7e7-0000-0000-0000-000000027002'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada27@test.local'), (:B, 'ben27@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada27'), (:B, 'ben27');

-- ---------------------------------------------------------------------------
-- Schema and grants
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'community_images_through_server' AND NOT tgisinternal) = 1,
  'schema: one community image trigger (running the migration twice adds nothing)');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'one_appeal_per_decision' AND NOT tgisinternal) = 2,
  'schema: the one-appeal trigger on both appeal tables');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.flag_appeals', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.report_appeals', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.flag_appeals', 'INSERT')
  AND has_table_privilege('authenticated', 'public.flag_appeals', 'SELECT')
  AND has_table_privilege('authenticated', 'public.report_appeals', 'UPDATE')
  AND has_table_privilege('service_role', 'public.flag_appeals', 'INSERT'),
  'grants: people read their appeals, staff still review them; only the server adds them');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_constraint WHERE conname IN ('flag_appeals_reason_length', 'report_appeals_reason_length')) = 2,
  'schema: the reason-length checks, once each');

-- ---------------------------------------------------------------------------
-- Community images
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);

INSERT INTO communities (id, name, display_name, created_by) VALUES (:K, 'night27', 'Night', :A);
INSERT INTO community_members (community_id, user_id, role) VALUES (:K, :A, 'admin');
SELECT FROM pg_temp.ok((SELECT count(*) FROM communities WHERE id = :K) = 1, 'create: a community without images, directly');

SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO communities (id, name, display_name, created_by, avatar_url) VALUES (%L, %L, %L, %L, %L)',
    :K2, 'other27', 'Other', :A, 'https://evil.test/a.png')) = '42501',
  'create: not with an avatar set directly');

UPDATE communities SET description = 'Late nights', rules = '[{"title":"Be kind","description":"Always"}]' WHERE id = :K;
SELECT FROM pg_temp.ok((SELECT description FROM communities WHERE id = :K) = 'Late nights', 'edit: the owner still edits text directly');

SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE communities SET avatar_url = %L WHERE id = %L', 'https://evil.test/a.png', :K)) = '42501',
  'edit: not the avatar directly');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE communities SET cover_url = %L WHERE id = %L', 'https://evil.test/b.png', :K)) = '42501',
  'edit: not the banner directly');
RESET ROLE;

SET ROLE service_role;
UPDATE communities SET avatar_url = 'https://img.test/avatars/a.png', cover_url = 'https://img.test/covers/b.png' WHERE id = :K;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT avatar_url = 'https://img.test/avatars/a.png' AND cover_url = 'https://img.test/covers/b.png' FROM communities WHERE id = :K),
  'edit: the server sets both');

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
UPDATE communities SET description = 'Still late' WHERE id = :K;
SELECT FROM pg_temp.ok(
  (SELECT description = 'Still late' AND avatar_url IS NOT NULL FROM communities WHERE id = :K),
  'edit: other fields still change directly, keeping the images');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Appeals
-- ---------------------------------------------------------------------------
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P, :A, '<p>post</p>', now() - interval '1 hour');
INSERT INTO fragment_flag_resolutions (id, fragment_id, status, resolved_at) VALUES (:FR, :P, 'resolved', now());
INSERT INTO user_report_resolutions (id, reported_user_id, status, resolved_at) VALUES (:UR, :A, 'resolved', now());
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO flag_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :FR, :A, 'This was a misunderstanding, please look again.')) = '42501',
  'appeal: not directly, even for your own post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO report_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :UR, :A, 'This was a misunderstanding, please look again.')) = '42501',
  'appeal: not directly about your account');
RESET ROLE;

SET ROLE service_role;
INSERT INTO flag_appeals (resolution_id, user_id, reason) VALUES (:FR, :A, 'This was a misunderstanding, please look again.');
INSERT INTO report_appeals (resolution_id, user_id, reason) VALUES (:UR, :A, 'This was a misunderstanding, please look again.');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT status FROM fragment_flag_resolutions WHERE id = :FR) = 'appealed'
  AND (SELECT status FROM user_report_resolutions WHERE id = :UR) = 'appealed',
  'appeal: the server adds them, and the decisions are marked appealed');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO flag_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :FR, :A, 'A second appeal about the same decision.')) = '23505',
  'appeal: once per decision (post)');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO report_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :UR, :A, 'A second appeal about the same decision.')) = '23505',
  'appeal: once per decision (account)');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO report_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :UR, :B, '   too short    ')) = '23514',
  'appeal: a reason of at least 20 characters');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format(
    'INSERT INTO report_appeals (resolution_id, user_id, reason) VALUES (%L, %L, %L)',
    :UR, :B, repeat('x', 1001))) = '23514',
  'appeal: and at most 1,000');
RESET ROLE;

-- Staff still review appeals with their own session.
UPDATE profiles SET is_moderator = true WHERE id = :B;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
UPDATE flag_appeals SET status = 'approved', reviewed_by = :B WHERE resolution_id = :FR;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT status FROM flag_appeals WHERE resolution_id = :FR) = 'approved',
  'review: a site moderator still updates an appeal');
