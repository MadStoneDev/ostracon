-- Tests for supabase/migrations/032_activity_lockdown.sql (F.35). Run by
-- scripts/test-db.sh after 032 has been applied twice.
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
-- A writes; F follows A; M moderates K, which A is in; C is an outsider; S
-- is staff.
\set A '''aaaaaaaa-0000-0000-0000-000000036001'''
\set F '''aaaaaaaa-0000-0000-0000-000000036002'''
\set M '''aaaaaaaa-0000-0000-0000-000000036003'''
\set C '''aaaaaaaa-0000-0000-0000-000000036004'''
\set S '''aaaaaaaa-0000-0000-0000-000000036005'''
\set PUB '''f3f3f3f3-0000-0000-0000-000000036001'''
\set FOL '''f3f3f3f3-0000-0000-0000-000000036002'''
\set CM1 '''c3c3c3c3-0000-0000-0000-000000036001'''
\set CM2 '''c3c3c3c3-0000-0000-0000-000000036002'''
\set K '''d3d3d3d3-0000-0000-0000-000000036001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada36@test.local'), (:F, 'fay36@test.local'), (:M, 'max36@test.local'), (:C, 'cat36@test.local'), (:S, 'sam36@test.local');
INSERT INTO public.profiles (id, username, is_moderator) VALUES
  (:A, 'ada36', false), (:F, 'fay36', false), (:M, 'max36', false), (:C, 'cat36', false), (:S, 'sam36', true);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:F), (:M), (:C), (:S) ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.follows (follower_id, following_id) VALUES (:F, :A);
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES
  (:PUB, :A, '<p>public</p>', now() - interval '1 hour', 'public'),
  (:FOL, :A, '<p>followers</p>', now() - interval '1 hour', 'followers');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:PUB, :F, 'hug'), (:FOL, :F, 'hug');
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES
  (:CM1, :PUB, :F, 'on public'), (:CM2, :FOL, :F, 'on followers');
INSERT INTO comment_reactions (comment_id, user_id, type)
  SELECT c, u, t.id FROM fragment_reaction_types t,
    (VALUES (:CM1::uuid, :A::uuid), (:CM1::uuid, :F::uuid), (:CM2::uuid, :A::uuid)) v(c, u) WHERE t.type = 'like';
INSERT INTO communities (id, name, display_name) VALUES (:K, 'k36', 'K');
INSERT INTO community_members (user_id, community_id, role) VALUES (:A, :K, 'member'), (:M, :K, 'moderator');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- The sweep: no activity table has a "readable by everyone" policy
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND cmd IN ('SELECT', 'ALL') AND qual = 'true' AND roles <> '{service_role}'
       AND tablename IN ('fragment_reactions', 'comment_reactions', 'message_reactions', 'follows', 'community_members',
         'saved_fragments', 'reposts', 'story_follows', 'series_follows', 'story_progress', 'story_chapter_reads',
         'fragment_comments', 'comment_edit_history', 'notifications', 'blocked_users', 'muted_users',
         'user_activity_days', 'subscriptions', 'conversation_participants', 'messages')),
  'sweep: no activity table is readable by everyone');

-- ---------------------------------------------------------------------------
-- Reactions
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
               WHERE has_table_privilege(r, 'public.fragment_reactions', p))
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fragment_reactions'),
  'reactions: no direct access for anon or authenticated');
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails('SELECT * FROM public.fragment_reactions') = '42501'
  AND pg_temp.fails(format('INSERT INTO public.fragment_reactions (fragment_id, user_id, reaction_key) VALUES (%L, %L, %L)', :PUB, :C, 'hug')) = '42501',
  'reactions: the table refuses a signed-in caller');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.fragment_reaction_summaries(ARRAY[:PUB, :FOL]::uuid[])) = 1
  AND public.fragment_people_counts(:FOL) IS NULL
  AND (SELECT count(*) FROM public.fragment_people(:FOL, 'reactions', NULL, NULL, 10)) = 0
  AND (SELECT count(*) FROM public.fragment_people(:PUB, 'reactions', NULL, NULL, 10)) = 1,
  'reactions: the functions answer for posts you can see, and only those');
SELECT pg_temp.as_user(:F);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.fragment_reaction_summaries(ARRAY[:PUB, :FOL]::uuid[])) = 2
  AND (SELECT count(*) FROM public.my_reacted_posts(NULL, NULL, 20)) = 2,
  'reactions: a follower sees both, and their own Reacted tab');
SELECT FROM pg_temp.ok(pg_temp.fails('SELECT * FROM public.feed_discover(NULL, NULL, NULL, 5)') IS DISTINCT FROM '42501',
  'reactions: Discover still ranks');
RESET ROLE;
DELETE FROM public.follows WHERE follower_id = :F AND following_id = :A;
SET ROLE authenticated;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.my_reacted_posts(NULL, NULL, 20)) = 1,
  'reactions: your Reacted tab drops a post you can''t see any more');
RESET ROLE;
INSERT INTO public.follows (follower_id, following_id) VALUES (:F, :A);

-- ---------------------------------------------------------------------------
-- Comment likes, follows, memberships, comments
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM comment_reactions) = 0
  AND (SELECT array_agg(comment_id) FROM public.comment_like_summaries(ARRAY[:CM1, :CM2]::uuid[])) = ARRAY[:CM1]::uuid[],
  'comment likes: not who; counts only under posts you can see');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM follows WHERE following_id = :A) = 0,
  'follows: an outsider can''t list who follows whom');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(user_id) FROM community_members WHERE community_id = :K) = ARRAY[:M]::uuid[],
  'memberships: an outsider sees who runs a community, not its members');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id) FROM fragment_comments WHERE id IN (:CM1, :CM2)) = ARRAY[:CM1]::uuid[],
  'comments: not on a post they can''t see');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM comment_reactions) = 2 AND (SELECT count(*) FROM follows) = 1
  AND EXISTS (SELECT 1 FROM community_members WHERE user_id = :A AND community_id = :K)
  AND (SELECT count(*) FROM fragment_comments WHERE id IN (:CM1, :CM2)) = 2,
  'your own likes, follows, followers, memberships and comments still show');
SELECT pg_temp.as_user(:M);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM community_members WHERE community_id = :K) = 2, 'memberships: its moderators see every member');
SELECT pg_temp.as_user(:S);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM community_members WHERE community_id = :K) = 2
  AND (SELECT count(*) FROM fragment_comments WHERE id IN (:CM1, :CM2)) = 2, 'staff see members and comments');
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM fragments WHERE id IN (:PUB, :FOL)) = 1
  AND (SELECT count(*) FROM follows) = 0 AND (SELECT count(*) FROM community_members) = 0
  AND (SELECT count(*) FROM fragment_comments WHERE id = :CM2) = 0
  AND pg_temp.fails('SELECT * FROM public.comment_reactions') = '42501'
  AND pg_temp.fails('SELECT * FROM public.comment_edit_history') = '42501',
  'signed out: public posts still read; no likes, follows, members or hidden comments');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Write functions
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_proc p, unnest(ARRAY['anon', 'authenticated']) r
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.prorettype <> 'trigger'::regtype
       AND p.provolatile = 'v'
       AND p.prosrc ~* '\m(insert\s+into|delete\s+from|update\s+(public\.)?[a-z_]+\s+(as\s+)?([a-z]+\s+)?set)\M'
       AND has_function_privilege(r, p.oid, 'execute')),
  'writes: no function that writes can be called by a client');
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.set_fragment_reaction(%L, %L)', :PUB, 'hug')) = '42501'
  AND pg_temp.fails(format('SELECT public.create_notification(%L, %L)', :A, 'follow')) = '42501'
  AND pg_temp.fails('SELECT public.touch_activity()') = '42501'
  AND pg_temp.fails(format('SELECT public.set_fragment_reaction_as(%L, %L, %L)', :C, :PUB, 'hug')) = '42501',
  'writes: refused when called directly');
RESET ROLE;
SET ROLE service_role;
SELECT FROM pg_temp.ok(public.set_fragment_reaction_as(:C, :PUB, 'hug') = 'hug', 'writes: the server still can');
RESET ROLE;
