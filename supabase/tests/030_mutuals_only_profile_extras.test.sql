-- Migration 030: "Photos and reactions for mutuals only" (F.34). What
-- mutuals, followers and strangers see is in supabase/tests/
-- profile_privacy.test.sql; this checks the edges: being mutuals never
-- beats a block or a suspension, and the setting's key is unchanged.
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

\set A '''aaaaaaaa-0000-0000-0000-000000034001'''
\set M '''aaaaaaaa-0000-0000-0000-000000034002'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada34@test.local'), (:M, 'max34@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada34'), (:M, 'max34');
INSERT INTO public.profile_private (user_id) VALUES (:A), (:M) ON CONFLICT (user_id) DO NOTHING;
UPDATE public.profile_private SET settings = COALESCE(settings, '{}'::jsonb) || '{"make_profile_private": true}'::jsonb
 WHERE user_id = :A;
INSERT INTO public.follows (follower_id, following_id) VALUES (:A, :M), (:M, :A);

SET ROLE authenticated;
SELECT pg_temp.as_user(:M);
SELECT FROM pg_temp.ok(public.profile_visible_to_viewer(:A), '030: a mutual can see the extras');
RESET ROLE;

INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:A, :M);
SET ROLE authenticated;
SELECT pg_temp.as_user(:M);
SELECT FROM pg_temp.ok(NOT public.profile_visible_to_viewer(:A), '030: a block hides them, mutuals or not');
RESET ROLE;
DELETE FROM public.blocked_users WHERE blocker_id = :A AND blocked_id = :M;

UPDATE public.profiles SET account_status = 'suspended' WHERE id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:M);
SELECT FROM pg_temp.ok(NOT public.profile_visible_to_viewer(:A), '030: a suspended account shows nothing, even to mutuals');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(public.profile_visible_to_viewer(:A), '030: the owner always sees their own');
RESET ROLE;
UPDATE public.profiles SET account_status = 'active' WHERE id = :A;

SELECT FROM pg_temp.ok(
  (SELECT settings -> 'make_profile_private' = 'true'::jsonb FROM public.profile_private WHERE user_id = :A),
  '030: the setting keeps its key and value (no data changes)');
SELECT FROM pg_temp.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.profile_visible_to_viewer(uuid)'::regprocedure),
  '030: still SECURITY DEFINER (reads follows and settings for the caller)');
