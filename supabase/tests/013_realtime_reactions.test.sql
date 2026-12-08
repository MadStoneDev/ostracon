-- Tests for supabase/migrations/013_realtime_reactions.sql. Run by
-- scripts/test-db.sh after 013 has been applied twice.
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
\set A '''aaaaaaaa-0000-0000-0000-000000013001'''
\set B '''aaaaaaaa-0000-0000-0000-000000013002'''
\set C '''aaaaaaaa-0000-0000-0000-000000013003'''
\set CONV '''cccccccc-0000-0000-0000-000000013001'''
\set MSG '''dddddddd-0000-0000-0000-000000013001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada13@test.local'), (:B, 'ben13@test.local'), (:C, 'cat13@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada13'), (:B, 'ben13'), (:C, 'cat13');
INSERT INTO public.conversations (id, is_group, initiated_by) VALUES (:CONV, false, :A);
INSERT INTO public.conversation_participants (conversation_id, user_id, status)
  VALUES (:CONV, :A, 'accepted'), (:CONV, :B, 'accepted');
INSERT INTO public.messages (id, conversation_id, sender_id, content) VALUES (:MSG, :CONV, :A, 'hi');
INSERT INTO public.message_reactions (message_id, user_id, emojis) VALUES (:MSG, :B, '["❤️"]');

SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions') = 1,
  'realtime: message_reactions is published once (after two runs)');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
      AND tablename IN ('fragments', 'fragment_comments', 'messages', 'notifications')) = 4,
  'realtime: the baseline tables are still published');
SELECT FROM pg_temp.ok(
  (SELECT relreplident FROM pg_class WHERE oid = 'public.message_reactions'::regclass) = 'd',
  'realtime: replica identity is the primary key only');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('anon', 'public.message_reactions', 'SELECT'),
  'realtime: anon cannot read (or subscribe to) reactions');

-- Realtime sends an INSERT/UPDATE only to subscribers whose SELECT policy
-- passes: members only.
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions) = 1, 'realtime: a member sees the reaction');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions) = 0, 'realtime: a non-member sees nothing');
RESET ROLE;

-- A pending group invitee isn't a member yet.
UPDATE public.conversation_participants SET status = 'pending' WHERE conversation_id = :CONV AND user_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions) = 0, 'realtime: a pending participant sees nothing');
RESET ROLE;
