-- "Make my profile private" (profile_private.settings.make_profile_private),
-- checked from a second account (F.30). No migration of its own: this pins
-- down exactly what the setting hides from a signed-in member who doesn't
-- follow you, so the Settings line (packages/shared/src/account-copy.ts,
-- PRIVATE_PROFILE_HINT) stays true. Run by scripts/test-db.sh after every
-- migration.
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

-- A: private profile. B: signed in, doesn't follow A. D: follows A.
\set A '''aaaaaaaa-0000-0000-0000-000000030001'''
\set B '''aaaaaaaa-0000-0000-0000-000000030002'''
\set D '''aaaaaaaa-0000-0000-0000-000000030004'''
\set PUB '''f5f5f5f5-0000-0000-0000-000000030001'''
\set FOL '''f5f5f5f5-0000-0000-0000-000000030002'''
\set MUT '''f5f5f5f5-0000-0000-0000-000000030003'''
\set LNK '''f5f5f5f5-0000-0000-0000-000000030004'''
\set DPOST '''f5f5f5f5-0000-0000-0000-000000030005'''
\set CH1 '''f5f5f5f5-0000-0000-0000-000000030006'''
\set ST '''d5d5d5d5-0000-0000-0000-000000030001'''
\set K '''c5c5c5c5-0000-0000-0000-000000030001'''

INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada30@test.local'), (:B, 'ben30@test.local'), (:D, 'dan30@test.local');
INSERT INTO public.profiles (id, username, display_name, bio, avatar_url, cover_url) VALUES
  (:A, 'ada30', 'Ada', 'Night nurse. Writes at 3am.', 'https://img.test/ada.jpg', 'https://img.test/ada-cover.jpg'),
  (:B, 'ben30', NULL, NULL, NULL, NULL),
  (:D, 'dan30', NULL, NULL, NULL, NULL);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:D) ON CONFLICT (user_id) DO NOTHING;
UPDATE public.profile_private SET settings = COALESCE(settings, '{}'::jsonb) || '{"make_profile_private": true}'::jsonb
 WHERE user_id = :A;
INSERT INTO public.follows (follower_id, following_id) VALUES (:D, :A), (:A, :D);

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
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key) VALUES (:DPOST, :A, 'vent.hug');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- What a signed-in member who doesn't follow A still sees
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT bio = 'Night nurse. Writes at 3am.' AND avatar_url IS NOT NULL AND cover_url IS NOT NULL AND display_name = 'Ada'
     FROM profiles WHERE id = :A),
  'private profile: the name, bio, avatar and banner still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :PUB),
  'private profile: public posts still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragments WHERE id = :LNK),
  'private profile: link-only posts open from their link (they''re never listed in feeds)');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE id IN (:FOL, :MUT)),
  'private profile: followers and mutuals posts stay hidden, as for any profile');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM stories WHERE id = :ST) AND EXISTS (SELECT 1 FROM fragments WHERE id = :CH1),
  'private profile: stories and their chapters still show');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM follows WHERE following_id = :A) = 1 AND (SELECT count(*) FROM follows WHERE follower_id = :A) = 1,
  'private profile: who follows them and who they follow still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM community_members WHERE user_id = :A AND community_id = :K),
  'private profile: the communities they''re in still show');
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM fragment_reactions WHERE user_id = :A AND fragment_id = :DPOST),
  'private profile: their reaction on someone''s post still shows on that post');

-- ...and what it hides from them
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0,
  'private profile: photos are hidden from people who don''t follow');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 0,
  'private profile: the Reacted tab is empty for people who don''t follow');

-- A follower sees the photos and Reacted again.
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1,
  'private profile: followers see the photos');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM public.profile_reacted_posts(:A, NULL, NULL, 20)) = 1,
  'private profile: followers see the Reacted tab (while it''s shown)');
RESET ROLE;

-- Following is enough: a private profile doesn't make following need approval.
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
INSERT INTO public.follows (follower_id, following_id) VALUES (:B, :A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A) = 1,
  'private profile: anyone who follows (no approval step) sees the photos');
RESET ROLE;
