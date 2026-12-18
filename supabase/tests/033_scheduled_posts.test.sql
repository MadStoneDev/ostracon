-- Tests for supabase/migrations/033_scheduled_posts.sql (F.36). Run by
-- scripts/test-db.sh after 033 has been applied twice (and
-- 033_scheduled_posts.pre.sql before it).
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
-- A writes (ada37, from the pre file). B is quoted. C is an outsider who
-- A's posts are public to. S is staff.
\set A '''aaaaaaaa-0000-0000-0000-000000037001'''
\set B '''aaaaaaaa-0000-0000-0000-000000037002'''
\set C '''aaaaaaaa-0000-0000-0000-000000037003'''
\set S '''aaaaaaaa-0000-0000-0000-000000037004'''
\set OLD1 '''f3f3f3f3-0000-0000-0000-000000037001'''
\set OLD2 '''f3f3f3f3-0000-0000-0000-000000037002'''
\set ORIG '''f3f3f3f3-0000-0000-0000-000000037003'''
\set DUE '''f3f3f3f3-0000-0000-0000-000000037004'''
\set ANON '''f3f3f3f3-0000-0000-0000-000000037005'''
\set Q '''f3f3f3f3-0000-0000-0000-000000037006'''
\set COMM '''f3f3f3f3-0000-0000-0000-000000037007'''
\set HEAVY '''f3f3f3f3-0000-0000-0000-000000037008'''
\set NOW '''f3f3f3f3-0000-0000-0000-000000037009'''
\set DRAFT '''f3f3f3f3-0000-0000-0000-000000037010'''
\set FOL '''f3f3f3f3-0000-0000-0000-000000037011'''
\set K '''d3d3d3d3-0000-0000-0000-000000037001'''
\set TAG '''e3e3e3e3-0000-0000-0000-000000037001'''

INSERT INTO auth.users (id, email) VALUES
  (:B, 'ben37@test.local'), (:C, 'cat37@test.local'), (:S, 'sam37@test.local');
INSERT INTO public.profiles (id, username, is_moderator) VALUES
  (:B, 'ben37', false), (:C, 'cat37', false), (:S, 'sam37', true);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:C), (:S) ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.communities (id, name, display_name) VALUES (:K, 'k37', 'K');
INSERT INTO public.community_members (user_id, community_id, role) VALUES (:A, :K, 'member');

-- Who can see a post: through the read policy, and the function that
-- mirrors it.
CREATE FUNCTION pg_temp.seen_by(p_user text, p_post uuid) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE v_policy boolean; v_function boolean;
BEGIN
  PERFORM pg_temp.as_user(p_user);
  SET LOCAL ROLE authenticated;
  v_policy := EXISTS (SELECT 1 FROM fragments WHERE id = p_post);
  v_function := public.viewer_can_see_fragment(p_post);
  RESET ROLE;
  IF v_policy <> v_function THEN RAISE EXCEPTION 'policy and function disagree on %', p_post; END IF;
  RETURN v_policy;
END $$;
CREATE FUNCTION pg_temp.rev(p_post uuid) RETURNS integer
LANGUAGE sql AS $$ SELECT revision FROM fragments WHERE id = p_post $$;
CREATE FUNCTION pg_temp.state(p_post uuid) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE WHEN NOT is_draft AND published_at <= clock_timestamp() AND scheduled_for IS NULL THEN 'published'
              WHEN is_draft AND scheduled_for IS NOT NULL AND published_at IS NULL THEN 'scheduled'
              WHEN is_draft AND scheduled_for IS NULL AND published_at IS NULL THEN 'draft'
              ELSE 'mixed up' END
    FROM fragments WHERE id = p_post $$;

-- ---------------------------------------------------------------------------
-- The conversion, and the site before F.36
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  pg_temp.state(:OLD1) = 'scheduled' AND pg_temp.state(:OLD2) = 'scheduled'
  AND (SELECT bool_and(scheduled_for = '2099-01-02 03:04:05+00' AND sensitive_confirmed AND user_id = :A)
         FROM fragments WHERE id IN (:OLD1, :OLD2))
  AND NOT EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = :OLD2),
  'converted: old scheduled posts keep their time, and an anonymous one its writer');
SELECT FROM pg_temp.ok(
  pg_temp.seen_by(:A, :OLD1) AND NOT pg_temp.seen_by(:C, :OLD1) AND NOT pg_temp.seen_by(:S, :OLD1),
  'scheduled: only the writer can read it, not even staff');

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:NOW, :A, '<p>now</p>', now() + interval '3 seconds');
SELECT FROM pg_temp.ok(pg_temp.state(:NOW) = 'published',
  'posted now: up at once, whatever the site''s clock says, never scheduled');
DELETE FROM fragments WHERE id = :NOW;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:NOW, :A, '<p>now</p>', now() + interval '1 hour');
SELECT FROM pg_temp.ok(pg_temp.state(:NOW) = 'scheduled', 'the old site''s schedule becomes a scheduled post');
UPDATE fragments SET is_draft = false WHERE id = :NOW;
SELECT FROM pg_temp.ok(pg_temp.state(:NOW) = 'published', 'publishing a scheduled post now takes the schedule off');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE fragments SET scheduled_for = now() WHERE id = %L', :NOW)) IS NULL AND pg_temp.state(:NOW) = 'published',
  'a post that''s up can''t be scheduled');

-- ---------------------------------------------------------------------------
-- Through the real due time
-- ---------------------------------------------------------------------------
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for) VALUES (:DUE, :A, '<p>due</p>', true, now() + interval '2 seconds');
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for, is_anonymous) VALUES (:ANON, :A, '<p>anon</p>', true, now() + interval '2 seconds', true);
RESET ROLE;
SELECT FROM pg_temp.ok(public.release_scheduled_post(:DUE, pg_temp.rev(:DUE), false) = 'not_due', 'release: not before it''s due');
SELECT pg_sleep(2.2);
SELECT FROM pg_temp.ok(
  (SELECT scheduled_for < now() FROM fragments WHERE id = :DUE)
  AND pg_temp.state(:DUE) = 'scheduled' AND NOT pg_temp.seen_by(:C, :DUE) AND NOT pg_temp.seen_by(:S, :DUE)
  AND NOT public.fragment_visible_to(:DUE, :C) AND NOT public.fragment_is_repostable(:DUE),
  'past its time but not released: still invisible everywhere');
SELECT pg_temp.as_user(:C);
SET ROLE authenticated;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_discover(NULL, NULL, NULL, 50) d WHERE d.id = :DUE)
  AND NOT EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:DUE]::uuid[])),
  '...and in no feed');
RESET ROLE;
SELECT FROM pg_temp.ok(public.release_scheduled_post(:DUE, pg_temp.rev(:DUE) - 1, false) = 'changed' AND pg_temp.state(:DUE) = 'scheduled',
  'release: refused at another revision');
SELECT pg_temp.rev(:DUE) AS "REV" \gset
SELECT FROM pg_temp.ok(public.release_scheduled_post(:DUE, :REV, false) = 'published', 'release: published');
SELECT FROM pg_temp.ok(
  pg_temp.state(:DUE) = 'published'
  AND (SELECT published_at > now() - interval '1 second' AND announce_pending FROM fragments WHERE id = :DUE)
  AND pg_temp.seen_by(:C, :DUE),
  'released: dated when it went up, not when it was due, and visible');
SELECT FROM pg_temp.ok(public.release_scheduled_post(:DUE, :REV, false) = 'changed',
  'release: an overlapping run does nothing');
SELECT public.release_scheduled_post(:ANON, pg_temp.rev(:ANON), false);
SELECT FROM pg_temp.ok(pg_temp.state(:ANON) = 'published'
  AND (SELECT user_id = public.anonymous_user_id() FROM fragments WHERE id = :ANON)
  AND (SELECT user_id = :A FROM fragment_authors WHERE fragment_id = :ANON),
  'released anonymous post: the writer''s id moves out of it');

-- ---------------------------------------------------------------------------
-- The checks at release
-- ---------------------------------------------------------------------------
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:ORIG, :B, '<p>original</p>', now() - interval '1 day');
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for, quote_of) VALUES (:Q, :A, '<p>q</p>', true, now() - interval '1 minute', :ORIG);
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for, community_id) VALUES (:COMM, :A, '<p>k</p>', true, now() - interval '1 minute', :K);
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for) VALUES (:HEAVY, :A, '<p>heavy</p>', true, now() - interval '1 minute');
RESET ROLE;

-- The original can't be read: nothing changes, and the failures are counted.
BEGIN;
CREATE OR REPLACE FUNCTION public.fragment_is_repostable(p_fragment_id uuid) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$ BEGIN RAISE EXCEPTION 'could not read' USING ERRCODE = '58030'; END $$;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.release_scheduled_post(%L, %s, false)', :Q, pg_temp.rev(:Q))) = '58030', 'a failed look-up is an error');
SELECT FROM pg_temp.ok(pg_temp.state(:Q) = 'scheduled' AND NOT EXISTS (SELECT 1 FROM notifications WHERE fragment_id = :Q),
  '...that leaves the post scheduled and tells nobody');
ROLLBACK;
SELECT FROM pg_temp.ok(
  public.note_release_failure(:Q, pg_temp.rev(:Q)) = 1 AND public.note_release_failure(:Q, pg_temp.rev(:Q)) = 2
  AND public.note_release_failure(:Q, pg_temp.rev(:Q)) = 3 AND public.note_release_failure(:Q, pg_temp.rev(:Q) + 1) IS NULL,
  'failed runs are counted, for this revision only');

CREATE FUNCTION pg_temp.attempt(p_post uuid, p_crisis boolean) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_result text; v_state text; v_notice text;
BEGIN
  v_result := public.release_scheduled_post(p_post, pg_temp.rev(p_post), p_crisis);
  v_state := pg_temp.state(p_post);
  SELECT string_agg(user_id::text || ' ' || type, ',') INTO v_notice FROM notifications WHERE fragment_id = p_post;
  RAISE EXCEPTION '%', v_result || ' ' || v_state || ' ' || COALESCE(v_notice, '-') USING ERRCODE = 'TRIAL';
EXCEPTION WHEN SQLSTATE 'TRIAL' THEN
  RETURN SQLERRM; -- undone, so the next case starts the same
END $$;
CREATE FUNCTION pg_temp.after_change(p_change text, p_post uuid, p_crisis boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE p_change;
  v := pg_temp.attempt(p_post, p_crisis);
  RAISE EXCEPTION '%', v USING ERRCODE = 'TRIAL';
EXCEPTION WHEN SQLSTATE 'TRIAL' THEN
  RETURN SQLERRM;
END $$;

SELECT FROM pg_temp.ok(pg_temp.attempt(:Q, false) = 'published published -', 'quote: the original is fine');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(pg_temp.after_change(change, :Q) = 'quote draft ' || :A || ' scheduled_unpublished')
     FROM unnest(ARRAY[
       format('DELETE FROM fragments WHERE id = %L', :ORIG),
       format('UPDATE fragments SET deleted_at = now() WHERE id = %L', :ORIG),
       format('UPDATE fragments SET visibility = ''followers'' WHERE id = %L', :ORIG),
       format('UPDATE fragments SET allow_reposts = false WHERE id = %L', :ORIG),
       format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :ORIG),
       format('UPDATE fragments SET is_anonymous = true WHERE id = %L', :ORIG),
       format('INSERT INTO blocked_users (blocker_id, blocked_id) VALUES (%L, %L)', :B, :A)]) change),
  'quote: deleted, private, quotes off, sensitive, anonymous or a block sends it to drafts and tells the writer once');
SELECT FROM pg_temp.ok(pg_temp.attempt(:COMM, false) = 'published published -', 'community: still a member');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(pg_temp.after_change(change, :COMM) = 'community draft ' || :A || ' scheduled_unpublished_community')
     FROM unnest(ARRAY[
       format('DELETE FROM community_members WHERE community_id = %L', :K),
       format('INSERT INTO community_bans (community_id, user_id) VALUES (%L, %L)', :K, :A),
       format('UPDATE communities SET post_permission = ''mods'' WHERE id = %L', :K)]) change),
  'community: left, banned or mods only sends it to drafts');
SELECT FROM pg_temp.ok(
  pg_temp.after_change(format('INSERT INTO community_bans (community_id, user_id, expires_at) VALUES (%L, %L, now() - interval ''1 day'')', :K, :A), :COMM) = 'published published -',
  'community: a ban that has run out doesn''t');
SELECT FROM pg_temp.ok(
  pg_temp.attempt(:HEAVY, true) = 'sensitive draft ' || :A || ' scheduled_unpublished_sensitive'
  AND pg_temp.after_change(format('UPDATE fragments SET is_sensitive = true WHERE id = %L', :HEAVY), :HEAVY, true) = 'published published -'
  AND pg_temp.after_change(format('UPDATE fragments SET sensitive_confirmed = true WHERE id = %L', :HEAVY), :HEAVY, true) = 'published published -',
  'crisis wording: goes up only if marked sensitive or confirmed');
UPDATE fragments SET sensitive_confirmed = true WHERE id = :HEAVY;
SELECT public.release_scheduled_post(:HEAVY, pg_temp.rev(:HEAVY), true);
SELECT FROM pg_temp.ok((SELECT NOT sensitive_confirmed FROM fragments WHERE id = :HEAVY),
  'that the writer was asked isn''t readable once it''s up');

-- ---------------------------------------------------------------------------
-- Tags
-- ---------------------------------------------------------------------------
INSERT INTO tags (id, tag, slug) VALUES (:TAG, 'tag37', 'tag37');
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_draft) VALUES (:DRAFT, :A, '<p>draft</p>', true);
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES (:FOL, :A, '<p>followers</p>', now(), 'followers');
INSERT INTO fragments_tags (fragment_id, tag_id) SELECT f, :TAG FROM unnest(ARRAY[:DRAFT, :FOL, :DUE, :OLD1]::uuid[]) f;
RESET ROLE;
CREATE FUNCTION pg_temp.tagged(p_user text) RETURNS uuid[]
LANGUAGE plpgsql AS $$
DECLARE v uuid[];
BEGIN
  PERFORM pg_temp.as_user(p_user);
  SET LOCAL ROLE authenticated;
  SELECT array_agg(fragment_id ORDER BY fragment_id) INTO v FROM fragments_tags WHERE tag_id = 'e3e3e3e3-0000-0000-0000-000000037001';
  RESET ROLE;
  RETURN v;
END $$;
SELECT FROM pg_temp.ok(
  pg_temp.tagged(:C) = ARRAY[:DUE]::uuid[]
  AND pg_temp.tagged(:A) = ARRAY[:OLD1, :DUE, :DRAFT, :FOL]::uuid[],
  'tags: a draft''s, a scheduled post''s and a private post''s are only for those who can see it');
SET ROLE anon;
SELECT set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragments_tags WHERE tag_id = :TAG), 'tags: signed out, public posts only');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Reactions, conversations
-- ---------------------------------------------------------------------------
SET ROLE service_role;
SELECT FROM pg_temp.ok(
  (SELECT previous IS NULL AND total = 1 AND viewer_reaction = 'hug' AND viewer_count = 1 FROM react_to_fragment_as(:C, :DUE, 'hug'))
  AND (SELECT previous IS NULL AND total = 2 AND viewer_reaction = 'joy' FROM react_to_fragment_as(:B, :DUE, 'joy')),
  'reacting returns the counts with it in them');
SELECT FROM pg_temp.ok(
  (SELECT previous = 'joy' AND total = 2 AND viewer_reaction = 'hug' AND viewer_count = 2 FROM react_to_fragment_as(:B, :DUE, 'hug')), 'switching');
SELECT FROM pg_temp.ok(
  (SELECT previous = 'hug' AND total = 1 AND viewer_reaction IS NULL FROM react_to_fragment_as(:B, :DUE, NULL)), 'and removing');
SELECT FROM pg_temp.ok(pg_temp.fails(format('SELECT * FROM react_to_fragment_as(%L, %L, ''hug'')', :C, :FOL)) = 'P0002',
  'a post you can''t see can''t be reacted to');

RESET ROLE;
UPDATE profile_private SET settings = '{"allow_messages": "everyone"}' WHERE user_id IN (:B, :S);
SET ROLE service_role;
SELECT start_conversation_as(:A, ARRAY[:B]::uuid[], false, 'x') AS dm \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT NOT is_accepted AND NOT is_group AND title IS NULL AND initiated_by = :A FROM conversations WHERE id = :'dm')
  AND (SELECT count(*) = 2 FROM conversation_participants WHERE conversation_id = :'dm'),
  'conversations: a 1:1 with someone who doesn''t follow you is a request');
INSERT INTO follows (follower_id, following_id) VALUES (:C, :A);
SET ROLE service_role;
SELECT start_conversation_as(:A, ARRAY[:B, :C]::uuid[], true, 'group') AS grp \gset
SELECT start_conversation_as(:A, ARRAY[:C]::uuid[], false, NULL) AS dm2 \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT string_agg(p.username || ' ' || cp.status, ', ' ORDER BY p.username) = 'ada37 accepted, ben37 pending, cat37 accepted'
     FROM conversation_participants cp JOIN profiles p ON p.id = cp.user_id WHERE cp.conversation_id = :'grp'),
  'conversations: in a group, people who don''t follow you are invited');
SELECT FROM pg_temp.ok((SELECT is_accepted FROM conversations WHERE id = :'dm2'), 'conversations: a 1:1 with a follower isn''t a request');
UPDATE profile_private SET settings = '{"allow_messages": "none"}' WHERE user_id = :B;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT start_conversation_as(%L, ARRAY[%L, %L]::uuid[], true, NULL)', :A, :C, :B)) = '42501'
  AND (SELECT count(*) = 3 FROM conversations WHERE initiated_by = :A),
  'conversations: someone who refuses messages stops it, and nothing is left behind');

SET ROLE authenticated;
SELECT FROM pg_temp.ok(
  (SELECT bool_and(pg_temp.fails(q) = '42501') FROM unnest(ARRAY[
    format('SELECT release_scheduled_post(%L, 1, false)', :Q),
    format('SELECT note_release_failure(%L, 1)', :Q),
    format('SELECT * FROM react_to_fragment_as(%L, %L, ''hug'')', :A, :DUE),
    format('SELECT start_conversation_as(%L, ARRAY[%L]::uuid[], false, NULL)', :A, :C)]) q),
  'the new functions are the server''s');
RESET ROLE;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND (qual ~ 'published_at' OR with_check ~ 'published_at')),
  'no read policy compares published_at to the clock');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~ 'published_at\s*<=\s*now\(\)'
                AND proname <> 'mark_fragment_edited'),
  'no feed or visibility function does');
