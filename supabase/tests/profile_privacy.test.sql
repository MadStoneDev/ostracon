-- "Photos and reactions for mutuals only" (profile_private.settings.
-- make_profile_private; "Make my profile private" until F.34), checked from
-- three other accounts: a mutual, a follower A doesn't follow back, and a
-- stranger (F.30; mutuals only since migration 030). Pins down exactly what
-- the setting hides, so the Settings line (packages/shared/src/
-- account-copy.ts, PRIVATE_PROFILE_HINT: "Only people you follow back can
-- see your photos and the posts you've reacted to.") stays true. Run by
-- scripts/test-db.sh after every migration.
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

-- A: the setting on. B: a stranger (signed in, no follows either way).
-- D: a mutual (follows A, A follows back). F: follows A, A doesn't follow back.
\set A '''aaaaaaaa-0000-0000-0000-000000030001'''
\set B '''aaaaaaaa-0000-0000-0000-000000030002'''
\set D '''aaaaaaaa-0000-0000-0000-000000030004'''
\set F '''aaaaaaaa-0000-0000-0000-000000030005'''
\set PUB '''f5f5f5f5-0000-0000-0000-000000030001'''
\set FOL '''f5f5f5f5-0000-0000-0000-000000030002'''
\set MUT '''f5f5f5f5-0000-0000-0000-000000030003'''
\set LNK '''f5f5f5f5-0000-0000-0000-000000030004'''
\set DPOST '''f5f5f5f5-0000-0000-0000-000000030005'''
\set CH1 '''f5f5f5f5-0000-0000-0000-000000030006'''
\set ST '''d5d5d5d5-0000-0000-0000-000000030001'''
\set K '''c5c5c5c5-0000-0000-0000-000000030001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada30@test.local'), (:B, 'ben30@test.local'), (:D, 'dan30@test.local'), (:F, 'fay30@test.local');
INSERT INTO public.profiles (id, username, display_name, bio, avatar_url, cover_url) VALUES
  (:A, 'ada30', 'Ada', 'Night nurse. Writes at 3am.', 'https://img.test/ada.jpg', 'https://img.test/ada-cover.jpg'),
  (:B, 'ben30', NULL, NULL, NULL, NULL),
  (:D, 'dan30', NULL, NULL, NULL, NULL),
  (:F, 'fay30', NULL, NULL, NULL, NULL);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:D), (:F) ON CONFLICT (user_id) DO NOTHING;
UPDATE public.profile_private SET settings = COALESCE(settings, '{}'::jsonb) || '{"make_profile_private": true}'::jsonb
 WHERE user_id = :A;
INSERT INTO public.follows (follower_id, following_id) VALUES (:D, :A), (:A, :D), (:F, :A);

SET ROLE service_role;
INSERT INTO public.profile_photos (user_id, photo_url, display_order) VALUES (:A, 'https://img.test/ada-1.jpg', 0);
INSERT INTO public.communities (id, name, display_name, member_count, join_type) VALUES
  (:K, 'night-shift-30', 'Night shift', 1, 'open');
INSERT INTO public.community_members (user_id, community_id) VALUES (:A, :K);
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:PUB, :A, '<p>ada public</p>', now() - interval '3 hours'),
  (:DPOST, :D, '<p>dan public</p>', now() - interval '3 hours');
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES
  (:FOL, :A, '<p>ada followers</p>', now() - interval '3 hours', 'followers'),
  (:MUT, :A, '<p>ada mutuals</p>', now() - interval '3 hours', 'mutuals'),
  (:LNK, :A, '<p>ada link only</p>', now() - interval '3 hours', 'ghost');
INSERT INTO public.stories (id, user_id, title, blurb) VALUES (:ST, :A, 'Salt Letters', 'A story.');
INSERT INTO fragments (id, user_id, content, published_at, story_id, post_type, chapter_position) VALUES
  (:CH1, :A, '<p>chapter one</p>', now() - interval '2 hours', :ST, 'story', 1);
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:DPOST, :A, 'hug');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- What a stranger still sees: the setting hides nothing else
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT bio = 'Night nurse. Writes at 3am.' AND avatar_url IS NOT NULL AND cover_url IS NOT NULL AND display_name = 'Ada'
     FROM profiles WHERE id = :A),
  'mutuals only: the name, bio, avatar and banner still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :PUB),
  'mutuals only: public posts still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :LNK),
  'mutuals only: link-only posts open from their link (they''re never listed in feeds)');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE id IN (:FOL, :MUT)),
  'mutuals only: followers and mutuals posts stay hidden from a stranger, as for any profile');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM stories WHERE id = :ST) AND EXISTS (SELECT 1 FROM fragments WHERE id = :CH1),
  'mutuals only: stories and their chapters still show');
SELECT FROM pg_temp.ok(
  (SELECT followers = 2 AND following = 1 FROM public.follow_counts(:A))
    AND (SELECT count(*) FROM public.follow_people(:A, 'followers')) = 2
    AND NOT EXISTS (SELECT 1 FROM follows WHERE following_id = :A),
  'mutuals only: who follows them and who they follow still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM public.profile_community_roles(:A) WHERE community_id = :K),
  'mutuals only: the communities they''re in still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM public.fragment_people(:DPOST, 'reactions', NULL, NULL, 10) WHERE user_id = :A),
  'mutuals only: their reaction on someone''s post still shows on that post');

-- ...and what it hides from a stranger
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0,
  'mutuals only: a stranger doesn''t see the photos');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 0,
  'mutuals only: a stranger''s Reacted tab is empty');

-- A follower A doesn't follow back: neither, though they follow.
SELECT pg_temp.as_user(:F);
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :FOL) AND NOT EXISTS (SELECT 1 FROM fragments WHERE id = :MUT),
  'mutuals only: a follower sees followers posts as usual (the setting doesn''t change who sees posts)');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0,
  'mutuals only: a follower who isn''t followed back doesn''t see the photos');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 0,
  'mutuals only: a follower who isn''t followed back gets an empty Reacted tab');

-- A mutual sees both.
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1,
  'mutuals only: a mutual sees the photos');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 1,
  'mutuals only: a mutual sees the Reacted tab (while it''s shown)');

-- A always sees their own.
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1
    AND (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 1,
  'mutuals only: the owner always sees their own photos and Reacted');
RESET ROLE;

-- Following alone isn't enough; being followed back is.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SET ROLE service_role;
INSERT INTO public.follows (follower_id, following_id) VALUES (:B, :A);
SET ROLE authenticated;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0,
  'mutuals only: following (no approval step) doesn''t show the photos on its own');
SELECT pg_temp.as_user(:A);
SET ROLE service_role;
INSERT INTO public.follows (follower_id, following_id) VALUES (:A, :B);
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1,
  'mutuals only: once A follows back, they see the photos');
SELECT pg_temp.as_user(:A);
SET ROLE service_role;
DELETE FROM public.follows WHERE follower_id = :A AND following_id = :B;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0,
  'mutuals only: when A stops following back, the photos are hidden again');
RESET ROLE;

-- Setting off: everyone signed in sees both, the stranger and the follower included.
UPDATE public.profile_private SET settings = settings || '{"make_profile_private": false}'::jsonb WHERE user_id = :A;
DELETE FROM public.follows WHERE follower_id = :B AND following_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1
    AND (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 1,
  'setting off: a stranger sees the photos and Reacted');
SELECT pg_temp.as_user(:F);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1,
  'setting off: a follower sees the photos');
RESET ROLE;
