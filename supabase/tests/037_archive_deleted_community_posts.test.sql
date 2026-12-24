-- Tests for supabase/migrations/037_archive_deleted_community_posts.sql
-- (G.2). Run by scripts/test-db.sh after 037 has been applied twice.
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

-- A writes; M is a mutual and a member; O is a stranger; S is site staff
-- (and a member).
\set A '''aaaaaaaa-0000-0000-0000-000000997001'''
\set M '''aaaaaaaa-0000-0000-0000-000000997002'''
\set O '''aaaaaaaa-0000-0000-0000-000000997003'''
\set S '''aaaaaaaa-0000-0000-0000-000000997004'''
\set K '''d3d3d3d3-0000-0000-0000-000000997001'''
\set K2 '''d3d3d3d3-0000-0000-0000-000000997002'''
\set ST '''59595959-0000-0000-0000-000000997001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'adag37@test.local'), (:M, 'mog37@test.local'), (:O, 'ozg37@test.local'), (:S, 'samg37@test.local');
INSERT INTO public.profiles (id, username, is_admin) VALUES
  (:A, 'adag37', false), (:M, 'mog37', false), (:O, 'ozg37', false), (:S, 'samg37', true);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:M), (:O), (:S) ON CONFLICT (user_id) DO NOTHING;
INSERT INTO follows (follower_id, following_id) VALUES (:M, :A), (:A, :M);
INSERT INTO communities (id, name, display_name) VALUES (:K, 'kg37', 'K'), (:K2, 'kg37b', 'K2');
INSERT INTO community_members (community_id, user_id, role) VALUES
  (:K, :A, 'admin'), (:K, :M, 'member'), (:K, :S, 'member') ON CONFLICT DO NOTHING;
INSERT INTO stories (id, user_id, title, community_id) VALUES (:ST, :A, 'Tale', :K);

CREATE FUNCTION pg_temp.p(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('f3f3f3f3-0000-0000-0000-0000009970' || lpad(n::text, 2, '0'))::uuid $$;

--  1 public   2 followers  3 mutuals  4 link only  5 anonymous
--  6 removed by a moderator  7 chapter  8 draft  9 scheduled
-- 10 another community's  11 no community  12 anonymous, link only
INSERT INTO fragments (id, user_id, content, visibility, is_anonymous, is_draft, published_at, scheduled_for, deleted_at, community_id)
SELECT pg_temp.p(n), :A, '<p>x</p>',
       CASE n WHEN 2 THEN 'followers' WHEN 3 THEN 'mutuals' WHEN 4 THEN 'ghost' WHEN 12 THEN 'ghost' ELSE 'public' END,
       n IN (5, 12), n IN (8, 9),
       CASE WHEN n NOT IN (8, 9) THEN now() - interval '1 hour' END,
       CASE WHEN n = 9 THEN now() + interval '1 day' END,
       CASE WHEN n = 6 THEN now() END,
       CASE n WHEN 10 THEN :K2::uuid WHEN 11 THEN NULL ELSE :K::uuid END
  FROM generate_series(1, 12) n WHERE n <> 7;
INSERT INTO fragments (id, user_id, content, published_at, community_id, story_id, chapter_position, post_type)
VALUES (pg_temp.p(7), :A, '<p>one</p>', now() - interval '1 hour', :K, :ST, 1, 'story');
INSERT INTO reposts (user_id, original_fragment_id) VALUES (:M, pg_temp.p(1));
INSERT INTO saved_fragments (user_id, fragment_id) VALUES (:M, pg_temp.p(1));
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (pg_temp.p(1), :M, 'hug');
INSERT INTO fragment_comments (fragment_id, user_id, content) VALUES (pg_temp.p(1), :O, 'hello');
SELECT public.grant_plus(:S, :A, NULL, NULL);
SELECT public.pin_post(:A, pg_temp.p(1));
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM pinned_posts WHERE fragment_id = pg_temp.p(1)), 'before: a post there can be pinned');

CREATE TEMP TABLE seen (step text, who uuid, id uuid, by_rls boolean, by_fn boolean);
GRANT ALL ON seen TO authenticated;
CREATE FUNCTION pg_temp.look(p_step text, uid uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO seen SELECT p_step, uid, pg_temp.p(n), EXISTS (SELECT 1 FROM fragments f WHERE f.id = pg_temp.p(n)),
                          public.viewer_can_see_fragment(pg_temp.p(n))
    FROM generate_series(1, 12) n;
$$;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A); SELECT pg_temp.look('before', :A);
SELECT pg_temp.as_user(:M); SELECT pg_temp.look('before', :M);
SELECT pg_temp.as_user(:O); SELECT pg_temp.look('before', :O);
SELECT pg_temp.as_user(:S); SELECT pg_temp.look('before', :S);
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM seen WHERE who = :O AND by_rls) = 7 AND (SELECT count(*) FROM seen WHERE who = :M AND by_rls) = 9,
  'before: a stranger sees the public and link-only posts, a mutual sees two more');

DELETE FROM communities WHERE id = :K;

SELECT FROM pg_temp.ok(
  (SELECT bool_and(visibility = 'archived' AND community_id IS NULL AND NOT is_draft)
     FROM fragments WHERE id IN (SELECT pg_temp.p(n) FROM unnest(ARRAY[1, 2, 3, 4, 5, 6, 7, 12]) n)),
  'deleted: everything published there is archived (any audience, anonymous, removed, a chapter)');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(is_draft AND scheduled_for IS NULL AND visibility = 'public') FROM fragments WHERE id IN (pg_temp.p(8), pg_temp.p(9)))
  AND (SELECT count(*) = 1 FROM notifications WHERE user_id = :A AND type = 'scheduled_community_deleted' AND fragment_id = pg_temp.p(9)),
  'deleted: drafts stay drafts, a scheduled post goes back to them and its writer is told');
SELECT FROM pg_temp.ok(
  (SELECT bool_and(visibility = 'public') FROM fragments WHERE id IN (pg_temp.p(10), pg_temp.p(11))),
  'deleted: other communities'' posts and posts without one aren''t touched');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM pinned_posts WHERE fragment_id = pg_temp.p(1)), 'deleted: it''s unpinned');
SELECT FROM pg_temp.ok((SELECT deleted_at IS NOT NULL FROM fragments WHERE id = pg_temp.p(6)), 'deleted: a removed post stays removed');

SET ROLE authenticated;
SELECT pg_temp.as_user(:A); SELECT pg_temp.look('after', :A);
SELECT pg_temp.as_user(:M); SELECT pg_temp.look('after', :M);
SELECT pg_temp.as_user(:O); SELECT pg_temp.look('after', :O);
SELECT pg_temp.as_user(:S); SELECT pg_temp.look('after', :S);
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT bool_and(by_rls) FROM seen WHERE step = 'after' AND who = :A),
  'reading: the writer still sees every one, the anonymous ones too');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(DISTINCT id ORDER BY id) = ARRAY[pg_temp.p(10), pg_temp.p(11)] FROM seen WHERE step = 'after' AND who <> :A AND by_rls)
  AND (SELECT count(*) = 6 FROM seen WHERE step = 'after' AND who <> :A AND by_rls),
  'reading: a mutual, a stranger and staff see none of them');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM seen WHERE by_rls <> by_fn),
  'reading: viewer_can_see_fragment() agrees with the policy');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM seen a JOIN seen b USING (who, id)
               WHERE a.step = 'after' AND b.step = 'before' AND a.by_rls AND NOT b.by_rls),
  'reading: nobody sees anything they didn''t see before');

SET ROLE authenticated;
SELECT pg_temp.as_user(:O);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM stories WHERE id = :ST), 'the story itself is hidden from others');
SELECT pg_temp.as_user(:M);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM fragment_comments WHERE fragment_id = pg_temp.p(1))
  AND NOT EXISTS (SELECT 1 FROM feed_following(NULL, NULL, 50) f WHERE f.id IN (SELECT pg_temp.p(n) FROM generate_series(1, 7) n))
  AND NOT EXISTS (SELECT 1 FROM feed_following_items(NULL, NULL, 50) f WHERE f.id IN (SELECT pg_temp.p(n) FROM generate_series(1, 7) n)),
  'a mutual who reposted it: not in feeds, and its comments are hidden');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM stories WHERE id = :ST), '...the writer still has their story');
RESET ROLE;

SELECT FROM pg_temp.ok(
  NOT public.fragment_is_repostable(pg_temp.p(1))
  AND NOT public.fragment_visible_to(pg_temp.p(1), :M)
  AND public.pin_post(:A, pg_temp.p(1)) IS DISTINCT FROM 'pinned'
  AND NOT EXISTS (SELECT 1 FROM pinned_posts WHERE fragment_id = pg_temp.p(1)),
  'an archived post can''t be reposted, pinned, or notified about');

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('UPDATE fragments SET visibility = ''public'' WHERE id = %L', pg_temp.p(1))) = '23514'
  AND pg_temp.fails(format('UPDATE fragments SET is_draft = true, published_at = NULL WHERE id = %L', pg_temp.p(1))) = '23514'
  AND pg_temp.fails(format('UPDATE fragments SET deleted_at = NULL WHERE id = %L', pg_temp.p(6))) IS NULL
  AND (SELECT visibility = 'archived' FROM fragments WHERE id = pg_temp.p(6)),
  'archived stays archived, for the server too; a removed one that''s put back is still archived');
INSERT INTO fragments (id, user_id, content, published_at, story_id, chapter_position, post_type)
VALUES (pg_temp.p(20), :A, '<p>two</p>', now(), :ST, 2, 'story');
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:O);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) = ARRAY[pg_temp.p(20)] FROM fragments WHERE story_id = :ST) AND EXISTS (SELECT 1 FROM stories WHERE id = :ST),
  'a new chapter shows the story again, with only that chapter');
RESET ROLE;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('DELETE FROM fragments WHERE id = %L', pg_temp.p(1))) IS NULL
  AND pg_temp.fails(format('DELETE FROM auth.users WHERE id = %L', :A)) IS NULL,
  'the writer can still delete one, and their account');

DELETE FROM communities WHERE id = :K2;
DELETE FROM fragments WHERE id::text LIKE 'f3f3f3f3-0000-0000-0000-0000009970%';
DELETE FROM stories WHERE id = :ST;
DELETE FROM auth.users WHERE id IN (:A, :M, :O, :S);
