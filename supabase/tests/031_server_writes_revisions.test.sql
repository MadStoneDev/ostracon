-- Tests for supabase/migrations/031_server_writes_revisions.sql (F.35). Run
-- by scripts/test-db.sh after 031 has been applied twice.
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
-- A: the writer. B: notified by A's post, reacts to it. C: an outsider.
-- F: follows A. S: staff.
\set A '''aaaaaaaa-0000-0000-0000-000000035001'''
\set B '''aaaaaaaa-0000-0000-0000-000000035002'''
\set C '''aaaaaaaa-0000-0000-0000-000000035003'''
\set F '''aaaaaaaa-0000-0000-0000-000000035004'''
\set S '''aaaaaaaa-0000-0000-0000-000000035005'''
\set ORIG '''f3f3f3f3-0000-0000-0000-000000035001'''
\set POST '''f3f3f3f3-0000-0000-0000-000000035002'''
\set OTHER '''f3f3f3f3-0000-0000-0000-000000035003'''
\set FOL '''f3f3f3f3-0000-0000-0000-000000035004'''
\set DRAFT '''f3f3f3f3-0000-0000-0000-000000035005'''
\set NSFW '''f3f3f3f3-0000-0000-0000-000000035006'''
\set MUT '''f3f3f3f3-0000-0000-0000-000000035007'''
\set GONE '''f3f3f3f3-0000-0000-0000-000000035008'''
\set LATER '''f3f3f3f3-0000-0000-0000-000000035009'''
\set MINE '''f3f3f3f3-0000-0000-0000-000000035010'''
\set CM1 '''c3c3c3c3-0000-0000-0000-000000035001'''
\set CM2 '''c3c3c3c3-0000-0000-0000-000000035002'''
\set K '''d3d3d3d3-0000-0000-0000-000000035001'''
\set KN '''d3d3d3d3-0000-0000-0000-000000035002'''
\set GRP '''e3e3e3e3-0000-0000-0000-000000035001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada35@test.local'), (:B, 'ben35@test.local'), (:C, 'cat35@test.local'),
  (:F, 'fay35@test.local'), (:S, 'sam35@test.local');
INSERT INTO public.profiles (id, username, is_moderator) VALUES
  (:A, 'ada35', false), (:B, 'ben35', false), (:C, 'cat35', false), (:F, 'fay35', false), (:S, 'sam35', true);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:C), (:F), (:S) ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.follows (follower_id, following_id) VALUES (:F, :A);

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:ORIG, :B, '<p>ben public</p>', now() - interval '3 hours'),
  (:OTHER, :A, '<p>ada elsewhere @ben35</p>', now() - interval '3 hours');
INSERT INTO fragments (id, user_id, content, published_at, quote_of) VALUES
  (:POST, :A, '<p>ada quoting, hi @cat35</p>', now() - interval '2 hours', :ORIG);
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES
  (:FOL, :A, '<p>followers</p>', now() - interval '2 hours', 'followers'),
  (:MUT, :A, '<p>mutuals</p>', now() - interval '2 hours', 'mutuals');
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:DRAFT, :A, '<p>draft</p>', true);
INSERT INTO fragments (id, user_id, content, published_at, is_nsfw) VALUES (:NSFW, :A, '<p>nsfw</p>', now() - interval '2 hours', true);
INSERT INTO fragments (id, user_id, content, published_at, deleted_at) VALUES (:GONE, :A, '<p>gone</p>', now() - interval '2 hours', now());
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:LATER, :A, '<p>later</p>', now() + interval '2 hours');
INSERT INTO fragments (id, user_id, content, published_at, is_anonymous) VALUES (:MINE, :A, '<p>already anonymous</p>', now() - interval '2 hours', true);
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:CM1, :POST, :A, 'ada comments'), (:CM2, :POST, :B, 'ben comments');
INSERT INTO communities (id, name, display_name, is_nsfw) VALUES (:K, 'k35', 'K', false), (:KN, 'kn35', 'KN', true);
INSERT INTO community_members (user_id, community_id, role) VALUES (:A, :K, 'moderator'), (:A, :KN, 'member');

-- ---------------------------------------------------------------------------
-- Making a published post anonymous: every notification that names the writer
-- ---------------------------------------------------------------------------
INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES
  (:C, :A, 'mention', :POST),
  (:B, :A, 'quote', :POST),
  (:B, :A, 'reaction', :POST),
  (:B, :A, 'repost', :POST),
  -- B's reaction to A's post names B, not the writer; A elsewhere stays A.
  (:A, :B, 'reaction', :POST),
  (:B, :A, 'mention', :OTHER);
INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id) VALUES (:B, :A, 'comment', :POST, :CM1);
INSERT INTO push_outbox (user_id, category, title, body, url, dedupe_key) VALUES
  (:F, 'chapter', 'New in a thread you follow', 'ada35 added to the thread', '/post/x', 'chapter:f3f3f3f3-0000-0000-0000-000000035002'),
  (:B, 'reply', 'ada35 replied to your comment', '', '/post/x', 'reply:c3c3c3c3-0000-0000-0000-000000035001'),
  (:A, 'reply', 'ben35 replied to your post', '', '/post/x', 'reply:c3c3c3c3-0000-0000-0000-000000035002');

UPDATE fragments SET is_anonymous = true WHERE id = :POST;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM notifications WHERE fragment_id = :POST AND actor_id = :A),
  'anonymous: no notification about the post names the writer');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE fragment_id = :POST AND actor_id = public.anonymous_user_id()
      AND type IN ('mention', 'quote', 'reaction', 'repost', 'comment')) = 5,
  'anonymous: mention, quote, reaction, repost and comment now come from Anonymous');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE user_id = :A AND type = 'reaction' AND fragment_id = :POST) = :B,
  'anonymous: other people''s notifications keep their names');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE fragment_id = :OTHER AND type = 'mention') = :A,
  'anonymous: the writer''s other posts keep their name');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(dedupe_key) FROM push_outbox WHERE user_id IN (:A, :B, :F) AND sent_at IS NULL)
    = ARRAY['reply:c3c3c3c3-0000-0000-0000-000000035002'],
  'anonymous: pushes still waiting that name the writer are dropped, others stay');

-- A notification written late (the server looked the writer up just before).
INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES (:F, :A, 'mention', :POST);
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE user_id = :F AND fragment_id = :POST) = public.anonymous_user_id(),
  'anonymous: a notification written afterwards never names the writer');

UPDATE fragments SET is_anonymous = false WHERE id = :POST;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE fragment_id = :POST AND actor_id = :A AND type IN ('mention', 'quote', 'comment')) >= 3
  AND (SELECT user_id FROM fragments WHERE id = :POST) = :A,
  'named again (the writer chose it): the notifications follow, as comments did already');

-- Rolled back together: one transaction.
BEGIN;
UPDATE fragments SET is_anonymous = true WHERE id = :POST;
ROLLBACK;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM notifications WHERE fragment_id = :POST AND actor_id = public.anonymous_user_id()) = 0,
  'anonymous: the post and its notifications change in one transaction');

-- ---------------------------------------------------------------------------
-- Revisions
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.rev(p uuid) RETURNS integer LANGUAGE sql AS $$ SELECT revision FROM fragments WHERE id = p $$;
CREATE TEMP TABLE r AS SELECT pg_temp.rev(:OTHER) AS n;
UPDATE fragments SET title = 'T' WHERE id = :OTHER;
SELECT FROM pg_temp.ok(pg_temp.rev(:OTHER) = (SELECT n + 1 FROM r), 'revision: goes up when the words change');
UPDATE fragments SET is_anonymous = true WHERE id = :OTHER;
SELECT FROM pg_temp.ok(pg_temp.rev(:OTHER) = (SELECT n + 2 FROM r), 'revision: goes up when a setting changes');
UPDATE fragments SET revision = revision + 1 WHERE id = :OTHER;
SELECT FROM pg_temp.ok(pg_temp.rev(:OTHER) = (SELECT n + 3 FROM r), 'revision: goes up by one when the server saves with nothing else changed');
UPDATE fragments SET quote_hidden = true, word_count = 9 WHERE id = :OTHER;
SELECT FROM pg_temp.ok(pg_temp.rev(:OTHER) = (SELECT n + 3 FROM r), 'revision: changes the writer didn''t make leave it');
UPDATE fragments SET revision = 1 WHERE id = :OTHER;
SELECT FROM pg_temp.ok(pg_temp.rev(:OTHER) = (SELECT n + 4 FROM r), 'revision: never goes back');
WITH stale AS (UPDATE fragments SET is_anonymous = false, revision = revision + 1
                WHERE id = :OTHER AND revision = (SELECT n FROM r) RETURNING 1)
SELECT FROM pg_temp.ok((SELECT count(*) FROM stale) = 0 AND (SELECT is_anonymous FROM fragments WHERE id = :OTHER),
  'revision: a stale save matches nothing, and the writer stays anonymous');

-- ---------------------------------------------------------------------------
-- viewer_can_see_fragment() says what row-level security on fragments says
-- ---------------------------------------------------------------------------
UPDATE profile_private SET show_nsfw = true WHERE user_id = :F;
RESET ROLE;
CREATE TEMP TABLE seen (who uuid, id uuid, by_rls boolean, by_fn boolean);
GRANT ALL ON seen TO authenticated, anon;
CREATE FUNCTION pg_temp.compare(uid uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO seen SELECT uid, p.id, EXISTS (SELECT 1 FROM fragments f WHERE f.id = p.id), public.viewer_can_see_fragment(p.id)
    FROM (SELECT ('f3f3f3f3-0000-0000-0000-0000000350' || lpad(n::text, 2, '0'))::uuid AS id FROM generate_series(1, 11) n) p;
$$;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A); SELECT pg_temp.compare(:A);
SELECT pg_temp.as_user(:B); SELECT pg_temp.compare(:B);
SELECT pg_temp.as_user(:C); SELECT pg_temp.compare(:C);
SELECT pg_temp.as_user(:F); SELECT pg_temp.compare(:F);
SELECT pg_temp.as_user(:S); SELECT pg_temp.compare(:S);
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
SELECT pg_temp.compare(NULL);
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM seen) = 66 AND NOT EXISTS (SELECT 1 FROM seen WHERE by_rls <> by_fn),
  'visibility: the function and the fragments policy agree for a writer, strangers, a follower, staff and signed out');
SELECT FROM pg_temp.ok(
  (SELECT count(DISTINCT by_fn) FROM seen WHERE id = :FOL) = 2 AND (SELECT count(DISTINCT by_fn) FROM seen WHERE id = :NSFW) = 2,
  'visibility: ...and the cases really differ');

-- ---------------------------------------------------------------------------
-- The server's versions of the write functions: for whoever it names
-- ---------------------------------------------------------------------------
SET ROLE service_role;
SELECT public.set_fragment_reaction_as(:B, :OTHER, 'hug');
SELECT FROM pg_temp.ok(
  (SELECT reaction_key FROM fragment_reactions WHERE fragment_id = :OTHER AND user_id = :B) = 'hug',
  'reaction: the server sets it for the person');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.set_fragment_reaction_as(%L, %L, %L)', :C, :FOL, 'hug')) = 'P0002',
  'reaction: not on a post that person can''t see');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.set_fragment_reaction_as(%L, %L, %L)', :C, :OTHER, 'nope')) = '22023'
  AND pg_temp.fails(format('SELECT public.set_fragment_reaction_as(NULL, %L, %L)', :OTHER, 'hug')) = '42501',
  'reaction: unknown keys and no person are refused');
SELECT public.set_fragment_reaction_as(:F, :FOL, 'hug');
SELECT public.create_notification_as(:F, :A, 'reaction', :FOL);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM notifications WHERE user_id = :A AND actor_id = :F AND type = 'reaction' AND reaction_key = 'hug'),
  'notification: written as the person the server names');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.create_notification_as(%L, %L, %L)', :C, :A, 'follow')) = '42501',
  'notification: the event still has to be real');
SELECT public.accept_terms_as(:C, '2026-01-01', '2026-01-01');
SELECT public.touch_activity_as(:C);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM terms_acceptances WHERE user_id = :C AND terms_version = '2026-01-01')
  AND EXISTS (SELECT 1 FROM user_activity_days WHERE user_id = :C),
  'terms and activity: recorded for the person');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.review_blocked_dms_as(%L, %L)', :C, :B)) = '42501'
  AND public.review_blocked_dms_as(:S, :B) = 0,
  'blocked DMs: staff only, still');
INSERT INTO conversations (id, is_group, initiated_by, is_accepted) VALUES (:GRP, true, :A, true);
INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES (:GRP, :A, 'accepted'), (:GRP, :F, 'accepted');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.leave_group_as(%L, %L)', :C, :GRP)) = 'P0002' AND public.leave_group_as(:F, :GRP),
  'leave group: only someone in it');
SELECT FROM pg_temp.ok(
  (SELECT status FROM conversation_participants WHERE conversation_id = :GRP AND user_id = :F) IS DISTINCT FROM 'accepted',
  'leave group: they''re out');
SELECT FROM pg_temp.ok(
  public.invite_to_group_as(:A, :GRP, :F) = 'pending'
  AND pg_temp.fails(format('SELECT public.invite_to_group_as(%L, %L, %L)', :C, :GRP, :B)) = 'P0002',
  'invite: only from someone in it');
RESET ROLE;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (proname LIKE '%\_as' OR proname = 'act_as')
     AND (has_function_privilege('authenticated', oid, 'execute') OR has_function_privilege('anon', oid, 'execute')))
  AND (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE '%\_as' AND proname <> 'act_as') = 9,
  'server versions: none can be called by clients');

-- ---------------------------------------------------------------------------
-- Scoped reads
-- ---------------------------------------------------------------------------
INSERT INTO comment_reactions (comment_id, user_id, type)
  SELECT :CM1, u, id FROM fragment_reaction_types, unnest(ARRAY[:B, :F]::uuid[]) u WHERE type = 'like';
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT like_count = 2 AND liked FROM public.comment_like_summaries(ARRAY[:CM1]::uuid[])),
  'comment likes: the count and whether you like it, not who');
SELECT FROM pg_temp.ok(
  (SELECT s.followers = 1 AND s.following = 0 FROM public.follow_counts(:A) s)
  AND (SELECT array_agg(user_id) FROM public.follow_people(:A, 'followers')) = ARRAY[:F]::uuid[]
  AND (SELECT count(*) FROM public.follow_people(:A, 'nonsense')) = 0,
  'follows: counts and lists come from functions');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(community_id) FROM public.profile_community_roles(:A)) = ARRAY[:K]::uuid[],
  'communities: someone''s list leaves out NSFW ones without the opt-in');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_community_roles(:A)) = 2, 'communities: your own list has them all');
RESET ROLE;
INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (:A, :B);
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.follow_people(:A, 'followers')) = 0 AND (SELECT count(*) FROM public.profile_community_roles(:A)) = 0,
  'follows and communities: no lists across a block');
RESET ROLE;
DELETE FROM blocked_users WHERE blocker_id = :A;

-- ---------------------------------------------------------------------------
-- Writes that overlap an edit (two other connections), in both orders: the
-- one that comes second waits for the first
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS dblink;
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
\set P1 '''f3f3f3f3-0000-0000-0000-000000035021'''
\set P2 '''f3f3f3f3-0000-0000-0000-000000035022'''
\set P3 '''f3f3f3f3-0000-0000-0000-000000035023'''
\set P4 '''f3f3f3f3-0000-0000-0000-000000035024'''
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:P1, :A, '<p>one</p>', now() - interval '1 hour'), (:P2, :A, '<p>two</p>', now() - interval '1 hour'),
  (:P3, :A, '<p>three</p>', now() - interval '1 hour'), (:P4, :A, '<p>four</p>', now() - interval '1 hour');

-- dblink needs a password login, which localhost doesn't ask for. psql runs
-- inside the database container (scripts/test-db.sh).
\set DBHOST `hostname -i | cut -d' ' -f1`
SELECT set_config('f35.host', :'DBHOST', false);

-- Runs p_first in an open transaction, starts p_second beside it, then
-- commits the first. Returns whether the second waited, and its error.
CREATE FUNCTION pg_temp.race(p_first text[], p_second text) RETURNS TABLE (waited boolean, err text)
LANGUAGE plpgsql AS $$
DECLARE
  c text := format('host=%s dbname=%s user=postgres password=postgres', current_setting('f35.host'), current_database());
  q text;
  st text;
BEGIN
  PERFORM dblink_connect('one', c);
  PERFORM dblink_connect('two', c);
  PERFORM dblink_exec('one', 'BEGIN');
  FOREACH q IN ARRAY p_first LOOP PERFORM dblink_exec('one', q); END LOOP;
  PERFORM dblink_send_query('two', p_second);
  PERFORM pg_sleep(0.5);
  waited := dblink_is_busy('two') = 1;
  PERFORM dblink_exec('one', 'COMMIT');
  SELECT r.s INTO st FROM dblink_get_result('two', false) AS r(s text);
  err := NULLIF(dblink_error_message('two'), 'OK');
  PERFORM dblink_disconnect('one');
  PERFORM dblink_disconnect('two');
  RETURN NEXT;
END $$;

SELECT FROM pg_temp.ok((SELECT waited AND err IS NULL FROM pg_temp.race(
  ARRAY[format('INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, %L)', :P1, :B, 'joy'),
        format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :B, :P1),
        format('INSERT INTO fragments (user_id, content, published_at, quote_of) VALUES (%L, %L, now(), %L)', :B, '<p>q</p>', :P1)],
  format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :P1))),
  'overlap: marking a post sensitive waits for a reaction, repost and quote being written');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_reactions WHERE fragment_id = :P1) AND NOT EXISTS (SELECT 1 FROM reposts WHERE original_fragment_id = :P1)
  AND (SELECT bool_and(quote_hidden) FROM fragments WHERE quote_of = :P1),
  'overlap: ...and then clears them');
SELECT FROM pg_temp.ok((SELECT waited AND err IS NOT NULL FROM pg_temp.race(
  ARRAY[format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :P2)],
  format('INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, %L)', :P2, :B, 'joy'))),
  'overlap: a reaction waits for the post being marked sensitive, and is refused');
SELECT FROM pg_temp.ok((SELECT waited AND err IS NOT NULL FROM pg_temp.race(
  ARRAY[format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :P3)],
  format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :B, :P3))),
  'overlap: so does a repost');
UPDATE fragments SET is_sensitive = false WHERE id = :P3;
SELECT FROM pg_temp.ok((SELECT waited AND err IS NOT NULL FROM pg_temp.race(
  ARRAY[format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :P3)],
  format('INSERT INTO fragments (user_id, content, published_at, quote_of) VALUES (%L, %L, now(), %L)', :B, '<p>q</p>', :P3))),
  'overlap: and a quote');
SELECT FROM pg_temp.ok((SELECT waited AND err IS NULL FROM pg_temp.race(
  ARRAY[format('INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES (%L, %L, %L, %L)', :C, :A, 'mention', :P4)],
  format('UPDATE fragments SET is_anonymous = true WHERE id = %L', :P4)))
  IS TRUE, 'overlap: going anonymous waits for a notification being written');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE fragment_id = :P4) = public.anonymous_user_id(),
  'overlap: ...and then rewrites it');
UPDATE fragments SET is_anonymous = false WHERE id = :P4;
DELETE FROM notifications WHERE fragment_id = :P4;
SELECT FROM pg_temp.ok((SELECT waited AND err IS NULL FROM pg_temp.race(
  ARRAY[format('UPDATE fragments SET is_anonymous = true WHERE id = %L', :P4)],
  format('INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES (%L, %L, %L, %L)', :C, :A, 'mention', :P4))),
  'overlap: a notification waits for the post going anonymous');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE fragment_id = :P4) = public.anonymous_user_id(),
  'overlap: ...and doesn''t name the writer');
