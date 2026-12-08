-- Tests for supabase/migrations/015_app_nsfw.sql. Run by scripts/test-db.sh
-- after 015 has been applied twice.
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

-- Signs in as uid with this auth session id (the access token's session_id).
CREATE FUNCTION pg_temp.as_session(uid text, sid text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', uid, false),
         set_config('request.jwt.claims',
           json_build_object('sub', uid, 'role', 'authenticated', 'session_id', sid)::text, false);
$$;

\set A '''aaaaaaaa-0000-0000-0000-000000015001'''
\set B '''aaaaaaaa-0000-0000-0000-000000015002'''
\set WEB '''5e550000-0000-4000-8000-000000015001'''
\set APP '''5e550000-0000-4000-8000-000000015002'''
\set P1 '''f1f1f1f1-0000-0000-0000-000000015001'''
\set P2 '''f1f1f1f1-0000-0000-0000-000000015002'''
\set PA '''f1f1f1f1-0000-0000-0000-000000015003'''
\set CN '''c0c0c0c0-0000-0000-0000-000000015001'''
\set CS '''c0c0c0c0-0000-0000-0000-000000015002'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada15@test.local'), (:B, 'ben15@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada15'), (:B, 'ben15');
INSERT INTO public.profile_private (user_id, date_of_birth) VALUES (:A, '1990-01-01'), (:B, '1990-01-01')
  ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth;
UPDATE public.profile_private SET show_nsfw = true, show_nsfw_changed_at = now() WHERE user_id = :A;

INSERT INTO fragments (id, user_id, content, published_at, is_nsfw) VALUES
  (:P1, :B, '<p>nsfw</p>', now() - interval '1 minute', true),
  (:P2, :B, '<p>sfw</p>', now() - interval '1 minute', false),
  (:PA, :A, '<p>ada nsfw</p>', now() - interval '1 minute', true);
INSERT INTO public.communities (id, name, display_name, is_nsfw) VALUES
  (:CN, 'after-dark-15', 'After dark', true), (:CS, 'daylight-15', 'Daylight', false);
INSERT INTO public.notifications (user_id, actor_id, type, fragment_id) VALUES
  (:A, :B, 'reaction', :PA), (:A, :B, 'follow', NULL);

SELECT FROM pg_temp.ok(
  (SELECT value FROM app_settings WHERE key = 'app_nsfw') = 'follow_web',
  'app nsfw: follows the web until the server says otherwise');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.app_sessions', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.app_settings', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.app_settings', 'UPDATE'),
  'app nsfw: sessions and settings are service role only');

-- Ada (opted in) has a web session and an app session.
SET ROLE service_role;
INSERT INTO app_sessions (session_id, user_id, platform) VALUES (:APP, :A, 'ios');
RESET ROLE;

-- follow_web: both sessions see what the opt-in allows.
SET ROLE authenticated;
SELECT pg_temp.as_session(:A, :APP);
SELECT FROM pg_temp.ok((SELECT count(*) FROM fragments WHERE id IN (:P1, :P2)) = 2, 'follow_web: the app sees NSFW with the opt-in');
SELECT FROM pg_temp.ok((SELECT count(*) FROM communities WHERE id IN (:CN, :CS)) = 2, 'follow_web: every community');
SELECT FROM pg_temp.ok((SELECT count(*) FROM notifications WHERE user_id = :A) = 2, 'follow_web: every notification');
SELECT pg_temp.as_session(:B, :WEB);
SELECT FROM pg_temp.ok((SELECT count(*) FROM fragments WHERE id = :PA) = 0, 'follow_web: no opt-in, no NSFW (as before)');
RESET ROLE;

-- off
SET ROLE service_role;
UPDATE app_settings SET value = 'off', updated_at = now() WHERE key = 'app_nsfw';
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_session(:A, :APP);
SELECT FROM pg_temp.ok(NOT public.viewer_shows_nsfw(), 'off: the app session never shows NSFW');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) FROM fragments WHERE id IN (:P1, :P2)) = ARRAY[:P2]::uuid[],
  'off: others'' NSFW posts are hidden from the app, opt-in or not');
SELECT FROM pg_temp.ok((SELECT count(*) FROM fragments WHERE id = :PA) = 1, 'off: authors still see their own NSFW posts');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) FROM communities WHERE id IN (:CN, :CS)) = ARRAY[:CS]::uuid[],
  'off: NSFW communities are hidden from the app');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(type) FROM notifications WHERE user_id = :A) = ARRAY['follow'],
  'off: notifications about NSFW posts are hidden from the app');

SELECT pg_temp.as_session(:A, :WEB);
SELECT FROM pg_temp.ok(public.viewer_shows_nsfw(), 'off: the web session is unaffected');
SELECT FROM pg_temp.ok((SELECT count(*) FROM fragments WHERE id IN (:P1, :P2)) = 2, 'off: the web still sees NSFW with the opt-in');
SELECT FROM pg_temp.ok((SELECT count(*) FROM communities WHERE id IN (:CN, :CS)) = 2, 'off: the web sees every community');
SELECT FROM pg_temp.ok((SELECT count(*) FROM notifications WHERE user_id = :A) = 2, 'off: the web sees every notification');

SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(public.viewer_shows_nsfw(), 'off: a token without session_id counts as web');
SELECT pg_temp.as_session(:A, 'not-a-uuid');
SELECT FROM pg_temp.ok(public.viewer_shows_nsfw(), 'off: a malformed session_id is ignored, not an error');
RESET ROLE;

SET ROLE service_role;
UPDATE app_settings SET value = 'follow_web' WHERE key = 'app_nsfw';
RESET ROLE;
