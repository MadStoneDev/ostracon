-- Tests for supabase/migrations/017_message_reaction_removals.sql. Run by
-- scripts/test-db.sh after 017 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000017001'''
\set B '''aaaaaaaa-0000-0000-0000-000000017002'''
\set C '''aaaaaaaa-0000-0000-0000-000000017003'''
\set CONV '''cccccccc-0000-0000-0000-000000017001'''
\set MSG '''dddddddd-0000-0000-0000-000000017001'''
\set MSG2 '''dddddddd-0000-0000-0000-000000017002'''

-- Backfill (fixture from 017_message_reaction_removals.pre.sql)
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL AND emojis = '[]'::jsonb FROM message_reactions
    WHERE message_id = 'dddddddd-0000-0000-0000-000000017aa1'),
  'backfill: an empty row from before is marked removed');
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NULL AND emojis = '["hug"]'::jsonb FROM message_reactions
    WHERE message_id = 'dddddddd-0000-0000-0000-000000017aa2'),
  'backfill: a live reaction is left alone');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM message_reactions WHERE id IS NULL) = 0
    AND (SELECT count(DISTINCT id) FROM message_reactions) = (SELECT count(*) FROM message_reactions),
  'backfill: every row has its own id');

-- Schema
SELECT FROM pg_temp.ok(
  (SELECT relreplident FROM pg_class WHERE oid = 'public.message_reactions'::regclass) = 'i'
    AND (SELECT indexrelid::regclass::text FROM pg_index
          WHERE indrelid = 'public.message_reactions'::regclass AND indisreplident) = 'message_reactions_id_key',
  'realtime: DELETE events carry the opaque id only');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions') = 1,
  'realtime: message_reactions is still published once');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.message_reactions'::regclass AND NOT tgisinternal
     AND tgname IN ('message_reactions_track_removal', 'message_reactions_soft_delete')) = 2,
  'schema: both triggers exist once (after two runs)');

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada17@test.local'), (:B, 'ben17@test.local'), (:C, 'cat17@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada17'), (:B, 'ben17'), (:C, 'cat17');
INSERT INTO public.conversations (id, is_group, initiated_by) VALUES (:CONV, false, :A);
INSERT INTO public.conversation_participants (conversation_id, user_id, status)
  VALUES (:CONV, :A, 'accepted'), (:CONV, :B, 'accepted');
INSERT INTO public.messages (id, conversation_id, sender_id, content)
  VALUES (:MSG, :CONV, :A, 'hi'), (:MSG2, :CONV, :A, 'again');

-- B reacts, then removes it: an UPDATE, so the row stays.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (:MSG, :B, '["hug"]');
UPDATE message_reactions SET emojis = '[]' WHERE message_id = :MSG AND user_id = :B;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL FROM message_reactions WHERE message_id = :MSG AND user_id = :B),
  'removal: an empty list marks the row removed');

-- Members can read the removal (so Realtime sends its UPDATE to them only).
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM message_reactions WHERE message_id = :MSG AND removed_at IS NOT NULL) = 1,
  'removal: a member sees the removed row');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions WHERE message_id = :MSG) = 0,
  'removal: a non-member sees nothing');
UPDATE message_reactions SET emojis = '["same"]' WHERE message_id = :MSG AND user_id = :B;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT emojis = '[]'::jsonb FROM message_reactions WHERE message_id = :MSG AND user_id = :B),
  'removal: a non-member cannot change someone else''s row');

-- Adding again clears removed_at on the same row.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
UPDATE message_reactions SET emojis = '["heard"]' WHERE message_id = :MSG AND user_id = :B;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NULL AND emojis = '["heard"]'::jsonb FROM message_reactions WHERE message_id = :MSG AND user_id = :B),
  'removal: reacting again clears removed_at');

-- Setting removed_at is a removal too.
UPDATE message_reactions SET removed_at = now() WHERE message_id = :MSG AND user_id = :B;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL AND emojis = '[]'::jsonb FROM message_reactions WHERE message_id = :MSG AND user_id = :B),
  'removal: setting removed_at empties the reactions');
UPDATE message_reactions SET emojis = '["hug"]' WHERE message_id = :MSG AND user_id = :B;

-- An older client's DELETE becomes a removal: no row is deleted.
DELETE FROM message_reactions WHERE message_id = :MSG AND user_id = :B;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL AND emojis = '[]'::jsonb FROM message_reactions WHERE message_id = :MSG AND user_id = :B),
  'delete: a signed-in client''s DELETE marks the row removed instead');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM message_reactions WHERE message_id = :MSG AND user_id = :B) = 1,
  'delete: the row is still there');

-- Removing your reaction works on a deleted message; adding doesn't.
INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (:MSG2, :B, '["hug"]');
UPDATE messages SET is_deleted = true WHERE id = :MSG2;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
UPDATE message_reactions SET emojis = '[]' WHERE message_id = :MSG2 AND user_id = :B;
SELECT FROM pg_temp.ok(
  pg_temp.fails($$UPDATE message_reactions SET emojis = '["hug"]'
    WHERE message_id = 'dddddddd-0000-0000-0000-000000017002'
      AND user_id = 'aaaaaaaa-0000-0000-0000-000000017002'$$) = '42501',
  'policy: reacting to a deleted message is refused');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL FROM message_reactions WHERE message_id = :MSG2 AND user_id = :B),
  'policy: removing a reaction from a deleted message works');

-- Inserting an empty row is a removed row.
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
INSERT INTO message_reactions (message_id, user_id, emojis) VALUES (:MSG, :A, '[]');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT removed_at IS NOT NULL FROM message_reactions WHERE message_id = :MSG AND user_id = :A),
  'insert: an empty insert is a removed row');

-- Cascades and the service role still delete for real.
DELETE FROM messages WHERE id = :MSG;
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions WHERE message_id = :MSG) = 0,
  'cascade: deleting a message deletes its reactions');
SET ROLE service_role;
DELETE FROM message_reactions WHERE message_id = :MSG2;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT count(*) FROM message_reactions WHERE message_id = :MSG2) = 0,
  'service role: deletes go ahead');
