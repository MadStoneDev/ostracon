-- Tests for supabase/migrations/016_expo_push_tickets.sql. Run by
-- scripts/test-db.sh after 016 has been applied twice.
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
\set A '''aaaaaaaa-0000-0000-0000-000000016001'''
INSERT INTO auth.users (id, email) VALUES (:A, 'ada16@test.local');

SET ROLE service_role;
INSERT INTO push_tickets (ticket_id, user_id, token) VALUES ('t-1', :A, 'ExponentPushToken[abcdefghij]');
SELECT FROM pg_temp.ok((SELECT count(*) FROM push_tickets) = 1, 'tickets: the service role keeps tickets');
SELECT FROM pg_temp.ok(
  pg_temp.fails('INSERT INTO push_tickets (ticket_id, user_id, token) VALUES (''t-1'', ''aaaaaaaa-0000-0000-0000-000000016001'', ''x'')') = '23505',
  'tickets: one row per ticket');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(pg_temp.fails('SELECT count(*) FROM push_tickets') = '42501', 'tickets: users can''t read them');
RESET ROLE;
SET ROLE anon;
SELECT FROM pg_temp.ok(pg_temp.fails('SELECT count(*) FROM push_tickets') = '42501', 'tickets: anon can''t read them');
RESET ROLE;

DELETE FROM auth.users WHERE id = :A;
SELECT FROM pg_temp.ok((SELECT count(*) FROM push_tickets) = 0, 'tickets: deleted with the account');
