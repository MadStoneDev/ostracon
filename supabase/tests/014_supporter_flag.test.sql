-- Tests for supabase/migrations/014_supporter_flag.sql. Run by
-- scripts/test-db.sh after 014 has been applied twice.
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
\set A '''aaaaaaaa-0000-0000-0000-000000014001'''
\set B '''aaaaaaaa-0000-0000-0000-000000014002'''
\set C '''aaaaaaaa-0000-0000-0000-000000014003'''
\set D '''aaaaaaaa-0000-0000-0000-000000014004'''
\set PKG '''eeeeeeee-0000-0000-0000-000000014001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada14@test.local'), (:B, 'ben14@test.local'), (:C, 'cat14@test.local'), (:D, 'dan14@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada14'), (:B, 'ben14'), (:C, 'cat14'), (:D, 'dan14');
INSERT INTO public.subscription_packages (id, name, display_name) VALUES (:PKG, 'plus14', 'Ostracon+');
INSERT INTO public.subscriptions (profile_id, package_id, status, current_period_end) VALUES
  (:A, :PKG, 'active', now() + interval '20 days'),
  (:B, :PKG, 'past_due', now() + interval '2 days'),
  (:C, :PKG, 'active', now() - interval '1 day'),
  (:D, :PKG, 'cancelled', now() + interval '20 days');

SET ROLE anon;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(x ORDER BY x) FROM public.supporter_ids(ARRAY[:A, :B, :C, :D]::uuid[]) x)
    = ARRAY[:A, :B]::uuid[],
  'supporters: active and past due count; a lapsed period and a cancelled plan do not');
SELECT FROM pg_temp.ok(public.is_supporter(:A) AND NOT public.is_supporter(:D), 'supporters: is_supporter for one profile');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.subscriptions) = 0,
  'supporters: anon still reads no subscriptions');
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT public.supporter_ids(array_fill(gen_random_uuid(), ARRAY[201]))') = '22023',
  'supporters: at most 200 ids a call');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(public.is_supporter(:B), 'supporters: signed-in users can read the flag');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(profile_id) FROM public.subscriptions) = ARRAY[:C]::uuid[],
  'supporters: other people''s subscriptions stay unreadable (own row only)');
RESET ROLE;
