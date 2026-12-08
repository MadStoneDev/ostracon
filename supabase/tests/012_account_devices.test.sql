-- Tests for supabase/migrations/012_account_devices.sql. Run by
-- scripts/test-db.sh after 012 has been applied twice.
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
\set A '''aaaaaaaa-0000-0000-0000-000000012001'''
\set B '''aaaaaaaa-0000-0000-0000-000000012002'''
\set C '''aaaaaaaa-0000-0000-0000-000000012003'''
\set D1 '''1111111111111111111111111111111111111111111111111111111111111111'''
\set D2 '''2222222222222222222222222222222222222222222222222222222222222222'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada12@test.local'), (:B, 'ben12@test.local'), (:C, 'cat12@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada12'), (:B, 'ben12'), (:C, 'cat12');

-- ===========================================================================
-- Recording (service role)
-- ===========================================================================
SET ROLE service_role;
SELECT public.record_account_device(:D1, :A);
SELECT public.record_account_device(:D1, :A);
SELECT public.record_account_device(:D1, :B);
SELECT public.record_account_device(:D2, :B);
SELECT public.record_account_device(:D2, :C);

SELECT FROM pg_temp.ok(
  (SELECT seen_count FROM account_devices WHERE device_hash = :D1 AND user_id = :A) = 2,
  'devices: recording again bumps the count, one row per device and account');
SELECT FROM pg_temp.ok(
  pg_temp.fails($q$SELECT public.record_account_device('not-a-hash', 'aaaaaaaa-0000-0000-0000-000000012001')$q$) = '23514',
  'devices: only hex SHA-256 hashes are stored');

SELECT FROM pg_temp.ok(
  (SELECT array_agg(username ORDER BY username) FROM public.accounts_sharing_device(:B)) = ARRAY['ada12', 'cat12'],
  'devices: ben shares a device with ada and cat');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(username) FROM public.accounts_sharing_device(:A)) = ARRAY['ben12'],
  'devices: ada only shares with ben (not cat, who used another device)');
SELECT FROM pg_temp.ok(
  (SELECT shared_devices FROM public.accounts_sharing_device(:B) WHERE username = 'ada12') = 1,
  'devices: counts the shared devices');
RESET ROLE;

-- ===========================================================================
-- Hidden from users
-- ===========================================================================
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT count(*) FROM account_devices') = '42501',
  'devices: users can''t read the table');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT public.record_account_device(%L, %L)$q$, :D1, :A)) = '42501',
  'devices: users can''t record devices');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT * FROM public.accounts_sharing_device(%L)$q$, :A)) = '42501',
  'devices: users can''t list accounts on a device');
RESET ROLE;

SET ROLE anon;
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT count(*) FROM account_devices') = '42501',
  'devices: hidden from anon');
RESET ROLE;

-- ===========================================================================
-- Deleting an account removes its rows
-- ===========================================================================
DELETE FROM auth.users WHERE id = :C;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM account_devices WHERE user_id = :C),
  'devices: rows go with the account');

\echo 'All 012_account_devices tests passed.'
