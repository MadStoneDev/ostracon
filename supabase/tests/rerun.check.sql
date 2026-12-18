-- After the second run of a migration: every row of every table is as it
-- was (see rerun.seed.sql). Then the seed goes.
\set ON_ERROR_STOP on
\set QUIET on
DO $$
DECLARE v_changed text;
BEGIN
  IF (SELECT n FROM rerun.before WHERE tbl = 'fragment_reactions') < 2
     OR (SELECT n FROM rerun.before WHERE tbl = 'notifications') < 6 THEN
    RAISE EXCEPTION 'FAIL: nothing was seeded';
  END IF;
  SELECT string_agg(format('%s (%s rows, then %s)', b.tbl, b.n, a.n), ', ') INTO v_changed
    FROM rerun.before b LEFT JOIN rerun.fingerprint() a USING (tbl)
   WHERE (a.n, a.hash) IS DISTINCT FROM (b.n, b.hash);
  IF v_changed IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: running it again changed data: %', v_changed;
  END IF;
  RAISE NOTICE 'ok - running it again keeps every row';
END $$;
DROP SCHEMA rerun CASCADE;
DELETE FROM public.profiles WHERE id IN ('eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002');
DELETE FROM auth.users WHERE id IN ('eeeeeeee-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002');
DELETE FROM public.fragments WHERE id::text LIKE 'eeeeeeee-0000-0000-0000-0000000000f_';
