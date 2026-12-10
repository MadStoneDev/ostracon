-- Tests for supabase/migrations/022_posts_feeds.sql. Run by
-- scripts/test-db.sh after 022 has been applied twice.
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

-- Does this statement fail?
CREATE FUNCTION pg_temp.fails(sql text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;

\set A '''aaaaaaaa-0000-0000-0000-000000022001'''
\set B '''aaaaaaaa-0000-0000-0000-000000022002'''
\set C '''aaaaaaaa-0000-0000-0000-000000022003'''
\set D '''aaaaaaaa-0000-0000-0000-000000022004'''
\set ANON '''00000000-0000-4000-a000-00000000a404'''
\set P1 '''f2f2f2f2-0000-0000-0000-000000022001'''
\set P2 '''f2f2f2f2-0000-0000-0000-000000022002'''
\set P3 '''f2f2f2f2-0000-0000-0000-000000022003'''
\set P4 '''f2f2f2f2-0000-0000-0000-000000022004'''
\set P5 '''f2f2f2f2-0000-0000-0000-000000022005'''
\set P6 '''f2f2f2f2-0000-0000-0000-000000022006'''
\set Q1 '''f2f2f2f2-0000-0000-0000-000000022101'''
\set Q2 '''f2f2f2f2-0000-0000-0000-000000022102'''
\set K1 '''c2c2c2c2-0000-0000-0000-000000022001'''

-- ---------------------------------------------------------------------------
-- Schema and grants
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'fragments' AND column_name = 'edited_at')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'fragments' AND column_name = 'allow_reposts')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'fragments' AND column_name = 'quote_of')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'messages' AND column_name = 'media_alt')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stories' AND column_name = 'cover_alt'),
  'schema: new columns');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.reposts', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.reposts', 'DELETE')
  AND NOT has_table_privilege('anon', 'public.reposts', 'SELECT')
  AND has_table_privilege('authenticated', 'public.reposts', 'SELECT'),
  'grants: reposts are written by the server only');
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('authenticated', 'public.hot_candidates(timestamp with time zone, integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.hot_candidates(timestamp with time zone, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.notify_mentions(uuid, uuid, uuid, text[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.fragments_under_review(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.fragment_visible_to(uuid, uuid)', 'EXECUTE'),
  'grants: ranking, review state and mentions are server only');
SELECT FROM pg_temp.ok(
  has_function_privilege('authenticated', 'public.feed_following_items(timestamp with time zone, uuid, integer)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.feed_hot_visible(uuid[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.fragment_post_extras(uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.fragment_post_extras(uuid[])', 'EXECUTE'),
  'grants: readers call the feed and card functions');
SELECT FROM pg_temp.ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.feed_following_items(timestamp with time zone, uuid, integer)'::regprocedure)
  AND (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.feed_hot_visible(uuid[])'::regprocedure)
  AND (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.fragment_post_extras(uuid[])'::regprocedure),
  'schema: reader functions run as the caller (row-level security applies)');

-- ---------------------------------------------------------------------------
-- People. A follows B. B blocks D. C is a stranger.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada22@test.local'), (:B, 'ben22@test.local'), (:C, 'cat22@test.local'), (:D, 'dan22@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada22'), (:B, 'ben22'), (:C, 'cat22'), (:D, 'dan22');
INSERT INTO public.follows (follower_id, following_id) VALUES (:A, :B);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:B, :D);

SET ROLE service_role;
-- B: P1 public (2h ago), P2 followers only, P3 public with reposts off.
-- C: P4 public (3h ago), P5 anonymous (by C). D: P6 public.
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P1, :B, '<p>one</p>', now() - interval '2 hours');
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES (:P2, :B, '<p>two</p>', now() - interval '1 hour', 'followers');
INSERT INTO fragments (id, user_id, content, published_at, allow_reposts) VALUES (:P3, :B, '<p>three</p>', now() - interval '30 minutes', false);
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P4, :C, '<p>four</p>', now() - interval '3 hours');
INSERT INTO fragments (id, user_id, content, is_anonymous, published_at) VALUES (:P5, :C, '<p>five</p>', true, now() - interval '20 minutes');
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:P6, :D, '<p>six</p>', now() - interval '10 minutes');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 1. Edited
-- ---------------------------------------------------------------------------
SET ROLE service_role;
UPDATE fragments SET comments_open = false WHERE id = :P1;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT edited_at IS NULL FROM fragments WHERE id = :P1), 'edited: settings alone don''t count');
SET ROLE service_role;
UPDATE fragments SET content = '<p>one</p>', title = '' WHERE id = :P1;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT edited_at IS NULL FROM fragments WHERE id = :P1), 'edited: saving the same words doesn''t count');
SET ROLE service_role;
UPDATE fragments SET content = '<p>one, fixed</p>' WHERE id = :P1;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT edited_at IS NOT NULL FROM fragments WHERE id = :P1), 'edited: new words on a live post');
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, is_draft, published_at) VALUES (:Q2, :A, '<p>draft</p>', true, NULL);
UPDATE fragments SET content = '<p>draft, changed</p>' WHERE id = :Q2;
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT edited_at IS NULL FROM fragments WHERE id = :Q2), 'edited: drafts change freely');
SET ROLE service_role;
DELETE FROM fragments WHERE id = :Q2;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 2. Reposts
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :A, :P1)),
  'reposts: users can''t write them directly');
RESET ROLE;

SET ROLE service_role;
INSERT INTO reposts (user_id, original_fragment_id, created_at) VALUES (:C, :P1, now() - interval '5 minutes');
RESET ROLE;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :A, :P2)),
  'reposts: not of a followers-only post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :A, :P3)),
  'reposts: not when the author turned them off');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :A, :P5)),
  'reposts: not of an anonymous post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :B, :P1)),
  'reposts: not your own');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO reposts (user_id, original_fragment_id) VALUES (%L, %L)', :D, :P1)),
  'reposts: not between people where one blocked the other');

-- Quotes
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO fragments (id, user_id, content, published_at, quote_of) VALUES (%L, %L, %L, now(), %L)', :Q2, :A, '<p>q</p>', :P5)),
  'quotes: not of an anonymous post');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO fragments (id, user_id, content, published_at, quote_of) VALUES (%L, %L, %L, now(), %L)', :Q2, :A, '<p>q</p>', :P3)),
  'quotes: not when reposts are off');
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at, quote_of) VALUES (:Q1, :C, '<p>quoting four</p>', now() - interval '1 minute', :P4);
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT quote_of FROM fragments WHERE id = :Q1) = :P4::uuid, 'quotes: a public post can be quoted');
SELECT FROM pg_temp.ok(
  NOT pg_temp.fails(format('UPDATE fragments SET content = %L WHERE id = %L', '<p>quoting four, edited</p>', :Q1)),
  'quotes: editing a quote post doesn''t check the original again');

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) FROM reposts WHERE original_fragment_id = :P1) = 1, 'reposts: readable for posts you can see');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails('INSERT INTO notifications (user_id, actor_id, type) VALUES (''aaaaaaaa-0000-0000-0000-000000022001'', ''aaaaaaaa-0000-0000-0000-000000022003'', ''quote'')') ,
  'notifications: users still can''t write them');
RESET ROLE;
SET ROLE service_role;
INSERT INTO notifications (user_id, actor_id, type, fragment_id) VALUES (:C, :A, 'quote', :Q1);
RESET ROLE;
SELECT FROM pg_temp.ok((SELECT count(*) FROM notifications WHERE type = 'quote') = 1, 'notifications: quote is a type');

-- ---------------------------------------------------------------------------
-- 3. Following with reposts (A follows B; B's posts, C's reposts)
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY sort_at DESC, id DESC) FROM feed_following_items(NULL, NULL, 20))
    = ARRAY[:P3, :P2, :P1]::uuid[],
  'following: followed people''s posts, newest first');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_following_items(NULL, NULL, 20) WHERE reposted_by IS NOT NULL),
  'following: reposts by people you don''t follow don''t show');
RESET ROLE;

-- A follows C now: C reposted P1 (B's) 5 minutes ago; it moves up as C's repost.
INSERT INTO public.follows (follower_id, following_id) VALUES (:A, :C);
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT reposted_by FROM feed_following_items(NULL, NULL, 20) WHERE id = :P1) = :C::uuid,
  'following: a followed person''s repost shows who reposted');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM feed_following_items(NULL, NULL, 20) WHERE id = :P1) = 1,
  'following: a reposted post shows once');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY sort_at DESC, id DESC) FROM feed_following_items(NULL, NULL, 20))
    = ARRAY[:Q1, :P1, :P3, :P2, :P4]::uuid[],
  'following: reposts sort by when they were reposted');
-- Paging: two at a time covers everything once.
SELECT FROM pg_temp.ok(
  (WITH p1 AS (SELECT * FROM feed_following_items(NULL, NULL, 2)),
        last1 AS (SELECT sort_at, id FROM p1 ORDER BY sort_at, id LIMIT 1),
        p2 AS (SELECT f.* FROM last1, feed_following_items(last1.sort_at, last1.id, 2) f),
        last2 AS (SELECT sort_at, id FROM p2 ORDER BY sort_at, id LIMIT 1),
        p3 AS (SELECT f.* FROM last2, feed_following_items(last2.sort_at, last2.id, 2) f)
   SELECT array_agg(id ORDER BY sort_at DESC, id DESC) FROM (SELECT * FROM p1 UNION ALL SELECT * FROM p2 UNION ALL SELECT * FROM p3) x)
    = ARRAY[:Q1, :P1, :P3, :P2, :P4]::uuid[],
  'following: paging by (sort_at, id) shows each post once');
RESET ROLE;

-- B turns reposts off on P1: it drops back to its own place.
SET ROLE service_role;
UPDATE fragments SET allow_reposts = false WHERE id = :P1;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT reposted_by IS NULL FROM feed_following_items(NULL, NULL, 20) WHERE id = :P1),
  'following: reposts of a post that no longer allows them stop showing');
RESET ROLE;
SET ROLE service_role;
UPDATE fragments SET allow_reposts = true WHERE id = :P1;
RESET ROLE;

-- A mutes C: C's repost and posts drop out.
INSERT INTO public.muted_users (muter_id, muted_id) VALUES (:A, :C);
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_following_items(NULL, NULL, 20) WHERE reposted_by = :C::uuid OR id IN (:P4, :Q1)),
  'following: muted people''s reposts and posts are left out');
RESET ROLE;
DELETE FROM public.muted_users WHERE muter_id = :A;

-- ---------------------------------------------------------------------------
-- 4. Hot
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  abs(hot_score(1, 1, now() - interval '2 hours', now()) - 8 / power(4, 1.5)) < 1e-9,
  'hot: (3 reactions + 5 comments) / (hours + 2)^1.5');
SELECT FROM pg_temp.ok(hot_score(0, 0, now(), now()) = 0, 'hot: nothing happening scores 0');

SET ROLE service_role;
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:P1, :A, 'vent.hug');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:P4, :A, 'vent.hug');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:P4, :B, 'vent.heard');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:P6, :A, 'vent.hug');
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES (:K1, :P4, :C, 'own comment');
RESET ROLE;

SET ROLE service_role;
SELECT FROM pg_temp.ok(
  (SELECT array_agg(id ORDER BY score DESC, id DESC) FROM hot_candidates(now(), 500) WHERE id::text LIKE 'f2f2f2f2-%-0000000220%') = ARRAY[:P6, :P4, :P1]::uuid[],
  'hot: ranked by reactions and comments, decaying with age');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM hot_candidates(now(), 500) WHERE id IN (:P2, :P3, :P5)),
  'hot: no posts without reactions or comments, and public only');
RESET ROLE;

-- A keyword flag on P6, a report on P1, a moderator removes P4: all out.
SET ROLE service_role;
INSERT INTO posts_moderation (post_id, reason, risk_level, status) VALUES (:P6, 'keyword', 'medium', 'pending');
INSERT INTO fragment_flags (reporter_id, fragment_id, reason, status) VALUES (:A, :P1, 'spam', 'pending');
UPDATE fragments SET deleted_at = now() WHERE id = :P4;
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM hot_candidates(now(), 500) WHERE id IN (:P1, :P4, :P6)),
  'hot: flagged, reported and removed posts stay out');
UPDATE posts_moderation SET status = 'resolved' WHERE post_id = :P6;
UPDATE fragment_flags SET status = 'dismissed' WHERE fragment_id = :P1;
UPDATE fragments SET deleted_at = NULL WHERE id = :P4;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM hot_candidates(now(), 500) WHERE id IN (:P1, :P4, :P6)) = 3,
  'hot: back once cleared');
RESET ROLE;

-- Per reader: B blocked D, so neither sees the other's posts in Hot.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:P6]::uuid[])),
  'hot: blocked authors are left out');
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:P1]::uuid[])),
  'hot: and so are people who blocked you');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM feed_hot_visible(ARRAY[:P1, :P4, :P6, :P2]::uuid[])) = 3,
  'hot: others see them (public posts only)');
RESET ROLE;
INSERT INTO public.muted_users (muter_id, muted_id) VALUES (:A, :D);
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:P6]::uuid[])),
  'hot: muted people are left out');
RESET ROLE;
UPDATE public.muted_users SET muted_until = now() - interval '1 minute' WHERE muter_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:P6]::uuid[])),
  'hot: a mute that has ended no longer hides them');
RESET ROLE;
DELETE FROM public.muted_users WHERE muter_id = :A;

-- NSFW: only with the opt-in.
SET ROLE service_role;
UPDATE fragments SET is_nsfw = true WHERE id = :P6;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM feed_hot_visible(ARRAY[:P6]::uuid[])),
  'hot: NSFW posts need the opt-in');
RESET ROLE;
SET ROLE service_role;
UPDATE fragments SET is_nsfw = false WHERE id = :P6;
RESET ROLE;

-- The feed tab can be Hot.
INSERT INTO public.profile_private (user_id, feed_tab) VALUES (:A, 'hot')
  ON CONFLICT (user_id) DO UPDATE SET feed_tab = 'hot';
SELECT FROM pg_temp.ok((SELECT feed_tab FROM profile_private WHERE user_id = :A) = 'hot', 'hot: remembered as the feed tab');

-- ---------------------------------------------------------------------------
-- 5. Mentions
-- ---------------------------------------------------------------------------
SET ROLE service_role;
-- B mentions A and C in P2 (followers only): A follows B, C doesn't.
SELECT FROM pg_temp.ok(
  (SELECT array_agg(m) FROM notify_mentions(:B, :P2, NULL, ARRAY['ada22', 'CAT22', 'nobody22', 'ben22']) AS m) = ARRAY[:A]::uuid[],
  'mentions: only people who can see the post (and never yourself)');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM notify_mentions(:B, :P2, NULL, ARRAY['ada22'])),
  'mentions: once per post');
-- B mentions D: B blocked D.
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM notify_mentions(:B, :P1, NULL, ARRAY['dan22'])),
  'mentions: not across a block');
-- Someone else can't send mentions as B's post.
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM notify_mentions(:A, :P1, NULL, ARRAY['cat22'])),
  'mentions: only the post''s writer');
-- C's anonymous post P5 mentions A: it comes from Anonymous.
SELECT FROM pg_temp.ok(
  (SELECT array_agg(m) FROM notify_mentions(:C, :P5, NULL, ARRAY['ada22']) AS m) = ARRAY[:A]::uuid[],
  'mentions: an anonymous post still notifies');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE user_id = :A AND type = 'mention' AND fragment_id = :P5) = :ANON::uuid,
  'mentions: without revealing the author');
-- A comment by A on P1 mentioning C.
INSERT INTO fragment_comments (id, fragment_id, user_id, content)
  VALUES ('c2c2c2c2-0000-0000-0000-000000022002', :P1, :A, 'hey @cat22');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(m) FROM notify_mentions(:A, :P1, 'c2c2c2c2-0000-0000-0000-000000022002', ARRAY['cat22']) AS m) = ARRAY[:C]::uuid[],
  'mentions: in comments');
SELECT FROM pg_temp.ok(
  (SELECT actor_id FROM notifications WHERE user_id = :C AND type = 'mention' AND comment_id = 'c2c2c2c2-0000-0000-0000-000000022002') = :A::uuid,
  'mentions: a named comment comes from its writer');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 6. Card extras
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT edited_at IS NOT NULL AND allow_reposts AND repost_count = 1 AND NOT viewer_reposted AND visibility = 'public'
     FROM fragment_post_extras(ARRAY[:P1]::uuid[])),
  'extras: edited, reposts allowed and counted');
SELECT FROM pg_temp.ok(
  (SELECT quote_available AND quote_username = 'cat22' AND quote_excerpt = 'four'
     FROM fragment_post_extras(ARRAY[:Q1]::uuid[])),
  'extras: a quote post carries its original''s card');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  (SELECT viewer_reposted FROM fragment_post_extras(ARRAY[:P1]::uuid[])),
  'extras: your own repost');
RESET ROLE;

-- The original is removed: the card isn't available, the quote stays.
SET ROLE service_role;
UPDATE fragments SET deleted_at = now() WHERE id = :P4;
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT quote_of = :P4::uuid AND NOT quote_available AND quote_excerpt IS NULL
     FROM fragment_post_extras(ARRAY[:Q1]::uuid[])),
  'extras: a removed original isn''t available');
RESET ROLE;
SET ROLE service_role;
UPDATE fragments SET deleted_at = NULL WHERE id = :P4;
RESET ROLE;
-- C blocks A: A can't see C's post inside the quote.
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:C, :A);
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT NOT quote_available FROM fragment_post_extras(ARRAY[:Q1]::uuid[])),
  'extras: an original across a block isn''t available');
RESET ROLE;
DELETE FROM public.blocked_users WHERE blocker_id = :C;

-- ---------------------------------------------------------------------------
-- 7. People sheet: Reposts
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(user_id) FROM fragment_people(:P1, 'reposts', NULL, NULL, 30)) = ARRAY[:C]::uuid[],
  'people: who reposted');
SELECT FROM pg_temp.ok(
  (fragment_people_counts(:P1) ->> 'reposts')::int = 1,
  'people: the Reposts tab is counted');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 8. Alt text
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_constraint
    WHERE conname IN ('messages_media_alt_length', 'stories_cover_alt_length')) = 2,
  'alt: up to 1000 characters');

-- Clean up what other tests might count.
SET ROLE service_role;
DELETE FROM notifications WHERE user_id IN (:A, :B, :C, :D);
DELETE FROM fragments WHERE id IN (:Q1, :P1, :P2, :P3, :P4, :P5, :P6);
RESET ROLE;
