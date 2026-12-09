-- Tests for supabase/migrations/008_feeds.sql. Run by scripts/test-db.sh
-- after 008 has been applied twice (and 008_feeds.pre.sql before it).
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

\set ANON '''00000000-0000-4000-a000-00000000a404'''
\set LIKE '''daa3148f-b839-4a06-8bb8-319bfe14a5cd'''

-- ===========================================================================
-- 0. Carry-over (fixture in 008_feeds.pre.sql)
-- ===========================================================================
SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragment_comments WHERE id = 'c8c8c8c8-0000-0000-0000-0000000000a1')
  AND (SELECT user_id = 'aaaaaaaa-0000-0000-0000-0000000008a1' FROM comment_authors
        WHERE comment_id = 'c8c8c8c8-0000-0000-0000-0000000000a1'),
  'carry-over: the author''s earlier comment on their anonymous post is now Anonymous');
SELECT FROM pg_temp.ok(
  (SELECT user_id = 'aaaaaaaa-0000-0000-0000-0000000008a2' FROM fragment_comments
    WHERE id = 'c8c8c8c8-0000-0000-0000-0000000000a2')
  AND NOT EXISTS (SELECT 1 FROM comment_authors WHERE comment_id = 'c8c8c8c8-0000-0000-0000-0000000000a2'),
  'carry-over: other people''s comments are untouched');
SELECT FROM pg_temp.ok(
  (SELECT actor_id = :ANON FROM notifications WHERE comment_id = 'c8c8c8c8-0000-0000-0000-0000000000a1'),
  'carry-over: notifications from that comment come from Anonymous');

-- ===========================================================================
-- 1. Anonymous authors' comments
-- ===========================================================================
\set A '''aaaaaaaa-0000-0000-0000-0000000008f1'''
\set B '''aaaaaaaa-0000-0000-0000-0000000008f2'''
\set Q1 '''f8f8f8f8-0000-0000-0000-000000000101'''
\set Q2 '''f8f8f8f8-0000-0000-0000-000000000102'''
\set CA1 '''c8c8c8c8-0000-0000-0000-000000000101'''
\set CA2 '''c8c8c8c8-0000-0000-0000-000000000102'''
\set CA3 '''c8c8c8c8-0000-0000-0000-000000000103'''
\set CB1 '''c8c8c8c8-0000-0000-0000-000000000104'''
\set CAR '''c8c8c8c8-0000-0000-0000-000000000105'''
\set CAX '''c8c8c8c8-0000-0000-0000-000000000106'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada8@test.local'), (:B, 'ben8@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada8'), (:B, 'ben8');

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_anonymous, published_at)
  VALUES (:Q1, :A, '<p>anon</p>', true, now());
INSERT INTO fragments (id, user_id, content, published_at)
  VALUES (:Q2, :B, '<p>ben''s</p>', now());
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:CA1, :Q1, :A, 'author on own anonymous post'),
  (:CB1, :Q1, :B, 'ben on it'),
  (:CA2, :Q2, :A, 'author elsewhere'),
  (:CA3, :Q1, :A, 'to be deleted');
INSERT INTO fragment_comments (id, fragment_id, user_id, parent_id, content)
  VALUES (:CAR, :Q1, :A, :CB1, 'author replies to ben');
RESET ROLE;

SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragment_comments WHERE id = :CA1)
  AND (SELECT user_id = :A FROM comment_authors WHERE comment_id = :CA1)
  AND (SELECT user_id = :ANON FROM fragment_comments WHERE id = :CAR),
  'comments: the author''s comments on their anonymous post belong to Anonymous');
SELECT FROM pg_temp.ok(
  (SELECT user_id = :B FROM fragment_comments WHERE id = :CB1)
  AND (SELECT user_id = :A FROM fragment_comments WHERE id = :CA2)
  AND NOT EXISTS (SELECT 1 FROM comment_authors WHERE comment_id IN (:CB1, :CA2)),
  'comments: others'' comments, and the author''s comments elsewhere, are untouched');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO fragment_comments (fragment_id, user_id, content) VALUES (%L, %L, 'x')$q$, :Q2, :ANON)) = '23514',
  'comments: nobody can comment as Anonymous directly');
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT apply_comment_anonymity()') IS NOT NULL
  AND pg_temp.fails('SELECT sync_comment_anonymity()') IS NOT NULL,
  'trigger functions are not callable directly');

-- Others can't find the author.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragment_comments WHERE id = :CA1)
  AND (SELECT count(*) = 0 FROM comment_authors)
  AND (SELECT count(*) = 0 FROM fragment_comments WHERE fragment_id = :Q1 AND user_id = :A),
  'comments: others read Anonymous and can''t see who wrote it');
-- Ben replies are fine; Ben likes the anonymous comment and tells "Anonymous".
INSERT INTO comment_reactions (comment_id, user_id, type) VALUES (:CA1, :B, :LIKE);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$SELECT create_notification(%L, 'comment_reaction', %L, %L)$q$, :A, :Q1, :CA1)) = '42501',
  'notifications: naming the real author of an anonymous comment fails (no oracle)');
SELECT create_notification(:ANON, 'comment_reaction', :Q1, :CA1) AS crid \gset
SELECT FROM pg_temp.ok(
  create_notification(:ANON, 'comment_reaction', :Q1, :CB1) IS NULL,
  'notifications: addressing Anonymous about a non-anonymous comment goes nowhere');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A AND actor_id = :B FROM notifications WHERE id = :'crid'),
  'notifications: a like on an anonymous comment reaches its real author');

-- The author sees and manages their anonymous comments.
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 3 FROM comment_authors WHERE comment_id IN (:CA1, :CA3, :CAR)),
  'comments: the author sees which anonymous comments are theirs');
-- A reply and a mention from an anonymous comment come from Anonymous.
SELECT create_notification(:B, 'comment', :Q1, :CAR) AS rid \gset
SELECT create_notification(:B, 'mention', :Q1, :CA1) AS mid \gset
DELETE FROM fragment_comments WHERE id = :CA3;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT actor_id = :ANON AND user_id = :B FROM notifications WHERE id = :'rid')
  AND (SELECT actor_id = :ANON AND user_id = :B FROM notifications WHERE id = :'mid'),
  'notifications: replies and mentions from an anonymous comment come from Anonymous');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragment_comments WHERE id = :CA3)
  AND NOT EXISTS (SELECT 1 FROM comment_authors WHERE comment_id = :CA3),
  'comments: the author can delete their anonymous comment');
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
DELETE FROM fragment_comments WHERE id = :CA1;
RESET ROLE;
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM fragment_comments WHERE id = :CA1),
  'comments: others can''t delete it');

-- Soft-deleted (removed): the author still sees it, others don't.
SET ROLE service_role;
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES (:CAX, :Q1, :A, 'removed later');
UPDATE fragment_comments SET deleted_at = now() WHERE id = :CAX;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM fragment_comments WHERE id = :CAX),
  'comments: the author still sees their removed anonymous comment');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) = 0 FROM fragment_comments WHERE id = :CAX),
  'comments: others don''t');
RESET ROLE;

-- Editing keeps it anonymous.
SET ROLE service_role;
UPDATE fragment_comments SET content = 'edited' WHERE id = :CA1;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT user_id = :ANON FROM fragment_comments WHERE id = :CA1),
  'comments: an edit keeps it anonymous');

-- Post no longer anonymous: the author's comments (and notifications) are theirs again.
SET ROLE service_role;
UPDATE fragments SET is_anonymous = false WHERE id = :Q1;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A FROM fragment_comments WHERE id = :CA1)
  AND (SELECT user_id = :A FROM fragment_comments WHERE id = :CAR)
  AND (SELECT user_id = :B FROM fragment_comments WHERE id = :CB1)
  AND NOT EXISTS (SELECT 1 FROM comment_authors ca JOIN fragment_comments c ON c.id = ca.comment_id
                   WHERE c.fragment_id = :Q1)
  AND (SELECT actor_id = :A FROM notifications WHERE id = :'rid'),
  'comments: when the post stops being anonymous, the author''s comments go back to them');
-- Anonymous again: taken over again.
SET ROLE service_role;
UPDATE fragments SET is_anonymous = true WHERE id = :Q1;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :ANON FROM fragment_comments WHERE id = :CA1)
  AND (SELECT user_id = :A FROM comment_authors WHERE comment_id = :CA1)
  AND (SELECT user_id = :B FROM fragment_comments WHERE id = :CB1)
  AND (SELECT user_id = :A FROM fragment_comments WHERE id = :CA2)
  AND (SELECT actor_id = :ANON FROM notifications WHERE id = :'rid'),
  'comments: made anonymous again, the author''s comments are Anonymous again');

-- ===========================================================================
-- 2. Feeds
-- ===========================================================================
\set V '''aaaaaaaa-0000-0000-0000-0000000008b1'''
\set F '''aaaaaaaa-0000-0000-0000-0000000008b2'''
\set X '''aaaaaaaa-0000-0000-0000-0000000008b3'''
\set M '''aaaaaaaa-0000-0000-0000-0000000008b4'''
\set K '''aaaaaaaa-0000-0000-0000-0000000008b5'''
\set R1 '''aaaaaaaa-0000-0000-0000-0000000008c1'''
\set R2 '''aaaaaaaa-0000-0000-0000-0000000008c2'''
\set R3 '''aaaaaaaa-0000-0000-0000-0000000008c3'''
\set COMM '''cccccccc-0000-0000-0000-0000000008d1'''

INSERT INTO auth.users (id, email) VALUES
  (:V, 'viewer8@test.local'), (:F, 'followed8@test.local'), (:X, 'stranger8@test.local'),
  (:M, 'muted8@test.local'), (:K, 'blocked8@test.local'),
  (:R1, 'r18@test.local'), (:R2, 'r28@test.local'), (:R3, 'r38@test.local');
INSERT INTO public.profiles (id, username) VALUES
  (:V, 'viewer8'), (:F, 'followed8'), (:X, 'stranger8'), (:M, 'muted8'), (:K, 'blocked8'),
  (:R1, 'r18'), (:R2, 'r28'), (:R3, 'r38');
INSERT INTO public.communities (id, name, display_name) VALUES (:COMM, 'feeds-eight', 'Feeds Eight');
INSERT INTO public.community_members (user_id, community_id) VALUES (:V, :COMM), (:X, :COMM), (:M, :COMM);
INSERT INTO public.follows (follower_id, following_id) VALUES (:V, :F);
INSERT INTO public.muted_users (muter_id, muted_id) VALUES (:V, :M);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:V, :K);
INSERT INTO public.tags (id, tag, slug) VALUES
  ('dddddddd-0000-0000-0000-0000000008e1', 'Spoilers8', 'spoilers8'),
  ('dddddddd-0000-0000-0000-0000000008e2', 'Politics8', 'politics8');
INSERT INTO public.profile_private (user_id, settings) VALUES
  (:V, '{"content_tag_blocklist": ["spoilers8"], "content_tag_mutelist": ["politics8"]}');

-- id → what it is. Times are minutes ago (all distinct).
CREATE TEMP TABLE feed_case (id uuid PRIMARY KEY, label text, in_following boolean, in_discover boolean);
INSERT INTO feed_case VALUES
  ('e8000000-0000-0000-0000-000000000001', 'followed public',              true,  true),
  ('e8000000-0000-0000-0000-000000000002', 'followed anonymous',           false, true),
  ('e8000000-0000-0000-0000-000000000003', 'community anonymous',          true,  true),
  ('e8000000-0000-0000-0000-000000000004', 'community public',             true,  true),
  ('e8000000-0000-0000-0000-000000000005', 'stranger public',              false, true),
  ('e8000000-0000-0000-0000-000000000006', 'own public',                   true,  true),
  ('e8000000-0000-0000-0000-000000000007', 'own anonymous',                true,  true),
  ('e8000000-0000-0000-0000-000000000008', 'followed ghost',               false, false),
  ('e8000000-0000-0000-0000-000000000009', 'followed followers-only',      true,  false),
  ('e8000000-0000-0000-0000-000000000010', 'followed draft',               false, false),
  ('e8000000-0000-0000-0000-000000000011', 'followed scheduled',           false, false),
  ('e8000000-0000-0000-0000-000000000012', 'muted in community',           false, false),
  ('e8000000-0000-0000-0000-000000000013', 'blocked public',               false, false),
  ('e8000000-0000-0000-0000-000000000014', 'followed blocked tag',         false, false),
  ('e8000000-0000-0000-0000-000000000015', 'followed muted tag',           true,  false),
  ('e8000000-0000-0000-0000-000000000016', 'stranger 8 days old',          false, false),
  ('e8000000-0000-0000-0000-000000000017', 'stranger nsfw',                false, false),
  ('e8000000-0000-0000-0000-000000000018', 'stranger popular, older',      false, true),
  ('e8000000-0000-0000-0000-000000000019', 'followed removed',             false, false),
  ('e8000000-0000-0000-0000-000000000020', 'own ghost',                    true,  false);
GRANT SELECT ON feed_case TO authenticated;

SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at, is_anonymous, community_id, visibility, is_draft, is_nsfw, deleted_at) VALUES
  ('e8000000-0000-0000-0000-000000000001', :F, 'x', now() - interval '1 minute',   false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000002', :F, 'x', now() - interval '2 minutes',  true,  NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000003', :X, 'x', now() - interval '3 minutes',  true,  :COMM, 'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000004', :X, 'x', now() - interval '4 minutes',  false, :COMM, 'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000005', :X, 'x', now() - interval '5 minutes',  false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000006', :V, 'x', now() - interval '6 minutes',  false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000007', :V, 'x', now() - interval '7 minutes',  true,  NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000008', :F, 'x', now() - interval '8 minutes',  false, NULL,  'ghost',     false, false, NULL),
  ('e8000000-0000-0000-0000-000000000009', :F, 'x', now() - interval '9 minutes',  false, NULL,  'followers', false, false, NULL),
  ('e8000000-0000-0000-0000-000000000010', :F, 'x', NULL,                          false, NULL,  'public',    true,  false, NULL),
  ('e8000000-0000-0000-0000-000000000011', :F, 'x', now() + interval '1 day',      false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000012', :M, 'x', now() - interval '12 minutes', false, :COMM, 'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000013', :K, 'x', now() - interval '13 minutes', false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000014', :F, 'x', now() - interval '14 minutes', false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000015', :F, 'x', now() - interval '15 minutes', false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000016', :X, 'x', now() - interval '8 days',     false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000017', :X, 'x', now() - interval '17 minutes', false, NULL,  'public',    false, true,  NULL),
  ('e8000000-0000-0000-0000-000000000018', :X, 'x', now() - interval '3 hours',    false, NULL,  'public',    false, false, NULL),
  ('e8000000-0000-0000-0000-000000000019', :F, 'x', now() - interval '19 minutes', false, NULL,  'public',    false, false, now()),
  ('e8000000-0000-0000-0000-000000000020', :V, 'x', now() - interval '21 minutes', false, NULL,  'ghost',     false, false, NULL);
INSERT INTO fragments_tags (fragment_id, tag_id) VALUES
  ('e8000000-0000-0000-0000-000000000014', 'dddddddd-0000-0000-0000-0000000008e1'),
  ('e8000000-0000-0000-0000-000000000015', 'dddddddd-0000-0000-0000-0000000008e2');
-- Popular: three likes and two comments.
INSERT INTO fragment_reactions (fragment_id, user_id, type) VALUES
  ('e8000000-0000-0000-0000-000000000018', :R1, :LIKE),
  ('e8000000-0000-0000-0000-000000000018', :R2, :LIKE),
  ('e8000000-0000-0000-0000-000000000018', :R3, :LIKE);
INSERT INTO fragment_comments (fragment_id, user_id, content) VALUES
  ('e8000000-0000-0000-0000-000000000018', :R1, 'nice'),
  ('e8000000-0000-0000-0000-000000000018', :R2, 'yes');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:V);

-- Following: exactly the right posts, strictly newest first.
CREATE TEMP TABLE got_following AS
  SELECT row_number() OVER () AS n, id, published_at FROM feed_following(NULL, NULL, 50);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM got_following g JOIN feed_case c USING (id) WHERE NOT c.in_following)
  AND (SELECT count(*) = 0 FROM feed_case c WHERE c.in_following
         AND NOT EXISTS (SELECT 1 FROM got_following g WHERE g.id = c.id))
  AND (SELECT count(*) = 0 FROM got_following g
         WHERE g.id::text LIKE 'e8%' AND g.id NOT IN (SELECT id FROM feed_case)),
  'following: follows, joined communities and your own; not anonymous posts by people you follow, ghosts, drafts, scheduled, muted, blocked, blocked tags or removed');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(a.published_at > b.published_at
                   OR (a.published_at = b.published_at AND a.id > b.id))
     FROM got_following a JOIN got_following b ON b.n = a.n + 1),
  'following: strictly newest first');
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 FROM got_following WHERE id = 'e8000000-0000-0000-0000-000000000002') = false
  AND (SELECT count(*) = 1 FROM got_following WHERE id = 'e8000000-0000-0000-0000-000000000003'),
  'following: anonymous posts in joined communities are in; anonymous posts by followed people are not');

-- Following pages: 3 at a time with the last row as the cursor = the full list.
CREATE TEMP TABLE paged_following (n serial, id uuid);
DO $$
DECLARE
  v_at timestamptz := NULL;
  v_id uuid := NULL;
  r record;
  v_rows int;
  v_guard int := 0;
BEGIN
  LOOP
    v_rows := 0;
    FOR r IN SELECT * FROM feed_following(v_at, v_id, 3) LOOP
      INSERT INTO paged_following (id) VALUES (r.id);
      v_at := r.published_at; v_id := r.id; v_rows := v_rows + 1;
    END LOOP;
    EXIT WHEN v_rows < 3;
    v_guard := v_guard + 1;
    EXIT WHEN v_guard > 50;
  END LOOP;
END $$;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY n) FROM paged_following)
    = (SELECT array_agg(id ORDER BY n) FROM got_following),
  'following: cursor pages add up to the whole feed, no gaps or repeats');

-- Discover.
CREATE TEMP TABLE got_discover AS
  SELECT row_number() OVER () AS n, id, published_at, score FROM feed_discover(now(), NULL, NULL, 50);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 0 FROM got_discover g JOIN feed_case c USING (id) WHERE NOT c.in_discover)
  AND (SELECT count(*) = 0 FROM feed_case c WHERE c.in_discover
         AND NOT EXISTS (SELECT 1 FROM got_discover g WHERE g.id = c.id)),
  'discover: recent public posts; not muted or blocked people, blocked or muted tags, ghosts, followers-only, NSFW (not opted in), old, removed');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(a.score > b.score OR (a.score = b.score AND a.id > b.id))
     FROM got_discover a JOIN got_discover b ON b.n = a.n + 1),
  'discover: ranked by score');
SELECT FROM pg_temp.ok(
  (SELECT n FROM got_discover WHERE id = 'e8000000-0000-0000-0000-000000000018')
    < (SELECT n FROM got_discover WHERE id = 'e8000000-0000-0000-0000-000000000005')
  AND (SELECT n FROM got_discover WHERE id = 'e8000000-0000-0000-0000-000000000001')
    < (SELECT n FROM got_discover WHERE id = 'e8000000-0000-0000-0000-000000000005'),
  'discover: engagement lifts an older post; with none, fresher ranks higher');
SELECT FROM pg_temp.ok(
  abs(discover_score(2, 1, now() - interval '2 hours', now()) - 12 / power(4::float8, 1.5)) < 1e-12
  AND abs(discover_score(0, 0, now() + interval '1 hour', now()) - 1 / power(2::float8, 1.5)) < 1e-12,
  'discover: score formula matches packages/shared/src/feeds.ts');

CREATE TEMP TABLE paged_discover (n serial, id uuid);
DO $$
DECLARE
  v_as_of timestamptz := now();
  v_score numeric := NULL;
  v_id uuid := NULL;
  r record;
  v_rows int;
  v_guard int := 0;
BEGIN
  LOOP
    v_rows := 0;
    FOR r IN SELECT * FROM feed_discover(v_as_of, v_score, v_id, 2) LOOP
      INSERT INTO paged_discover (id) VALUES (r.id);
      v_score := r.score; v_id := r.id; v_rows := v_rows + 1;
    END LOOP;
    EXIT WHEN v_rows < 2;
    v_guard := v_guard + 1;
    EXIT WHEN v_guard > 50;
  END LOOP;
END $$;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY n) FROM paged_discover)
    = (SELECT array_agg(id ORDER BY n) FROM got_discover),
  'discover: cursor pages add up to the whole feed, no gaps or repeats');
-- The cursor carries the score as a JSON number (a double): it must come back exact.
SELECT FROM pg_temp.ok(
  (SELECT bool_and(score::float8::numeric = score AND scale(score) <= 9) FROM got_discover),
  'discover: scores survive the trip through a JSON cursor');
RESET ROLE;

-- Followers-only posts reach followers only.
SET ROLE authenticated;
SELECT pg_temp.as_user(:X);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_following(NULL, NULL, 50) WHERE id = 'e8000000-0000-0000-0000-000000000009'),
  'following: RLS still applies (followers-only posts of people you don''t follow)');
RESET ROLE;

-- NSFW opt-in shows it in Discover.
SET ROLE service_role;
UPDATE profile_private SET show_nsfw = true, show_nsfw_changed_at = now() WHERE user_id = :V;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:V);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM feed_discover(now(), NULL, NULL, 50) WHERE id = 'e8000000-0000-0000-0000-000000000017'),
  'discover: NSFW posts after opting in');

-- ===========================================================================
-- 3. The saved tab, and who can call the feeds
-- ===========================================================================
UPDATE profile_private SET feed_tab = 'discover' WHERE user_id = :V;
SELECT FROM pg_temp.ok(
  (SELECT feed_tab = 'discover' FROM profile_private WHERE user_id = :V)
  AND pg_temp.fails(format($q$UPDATE profile_private SET feed_tab = 'trending' WHERE user_id = %L$q$, :V)) = '23514',
  'feed tab: users save following or discover, nothing else');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claims', '{"role": "anon"}', false);
SET ROLE anon;
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT * FROM feed_following()') = '42501'
  AND pg_temp.fails('SELECT * FROM feed_discover()') = '42501',
  'feeds: signed-out callers are refused');
RESET ROLE;

SELECT FROM pg_temp.ok(true, '008 tests complete');
