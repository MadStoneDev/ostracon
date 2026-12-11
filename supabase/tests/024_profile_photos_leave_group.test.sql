-- Tests for supabase/migrations/024_profile_photos_leave_group.sql. Run by
-- scripts/test-db.sh after 024 has been applied twice.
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

CREATE FUNCTION pg_temp.fails(sql text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sql;
  RETURN false;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $$;

-- A owns the photos. B follows nobody. C is blocked by A. D follows A.
-- E is suspended. F is staff.
\set A '''aaaaaaaa-0000-0000-0000-000000024001'''
\set B '''aaaaaaaa-0000-0000-0000-000000024002'''
\set C '''aaaaaaaa-0000-0000-0000-000000024003'''
\set D '''aaaaaaaa-0000-0000-0000-000000024004'''
\set E '''aaaaaaaa-0000-0000-0000-000000024005'''
\set F '''aaaaaaaa-0000-0000-0000-000000024006'''
\set P1 '''f4f4f4f4-0000-0000-0000-000000024001'''
\set P2 '''f4f4f4f4-0000-0000-0000-000000024002'''
\set P3 '''f4f4f4f4-0000-0000-0000-000000024003'''
\set G1 '''c4c4c4c4-0000-0000-0000-000000024001'''
\set DM '''c4c4c4c4-0000-0000-0000-000000024002'''

-- ---------------------------------------------------------------------------
-- Schema and grants
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profile_photos' AND column_name = 'alt_text')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profile_photos' AND column_name = 'photo_key')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'conversation_participants' AND column_name = 'left_at'),
  'schema: alt text, photo key and left_at');
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.profile_photos', 'INSERT')
  AND has_table_privilege('authenticated', 'public.profile_photos', 'DELETE')
  AND has_column_privilege('authenticated', 'public.profile_photos', 'alt_text', 'UPDATE')
  AND has_column_privilege('authenticated', 'public.profile_photos', 'display_order', 'UPDATE')
  AND NOT has_column_privilege('authenticated', 'public.profile_photos', 'photo_url', 'UPDATE')
  AND NOT has_column_privilege('authenticated', 'public.profile_photos', 'user_id', 'UPDATE'),
  'grants: users can''t add photos or change their URLs, only alt text, order and deleting');
SELECT FROM pg_temp.ok(
  NOT has_function_privilege('anon', 'public.profile_reacted_posts(uuid, timestamp with time zone, uuid, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.leave_group(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.invite_to_group(uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.leave_group(uuid)', 'EXECUTE'),
  'grants: the new functions are for signed-in users');

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada24@test.local'), (:B, 'ben24@test.local'), (:C, 'cat24@test.local'),
  (:D, 'dan24@test.local'), (:E, 'eve24@test.local'), (:F, 'fay24@test.local');
INSERT INTO public.profiles (id, username, display_name) VALUES
  (:A, 'ada24', 'Ada'), (:B, 'ben24', NULL), (:C, 'cat24', NULL),
  (:D, 'dan24', NULL), (:E, 'eve24', NULL), (:F, 'fay24', NULL);
UPDATE public.profiles SET is_moderator = true WHERE id = :F;
UPDATE public.profiles SET account_status = 'suspended' WHERE id = :E;
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:C), (:D), (:E), (:F)
  ON CONFLICT (user_id) DO NOTHING;
INSERT INTO public.follows (follower_id, following_id) VALUES (:D, :A), (:B, :D), (:D, :B), (:A, :B), (:B, :A);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:A, :C);

-- ---------------------------------------------------------------------------
-- 1. Profile photos
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  pg_temp.fails($$INSERT INTO public.profile_photos (user_id, photo_url) VALUES ('aaaaaaaa-0000-0000-0000-000000024001', 'https://evil.example/x.jpg')$$),
  'photos: a user can''t add a photo themselves (only the server, after the check)');
RESET ROLE;

SET ROLE service_role;
INSERT INTO public.profile_photos (user_id, photo_url, display_order)
SELECT :A, 'https://img.test/a' || g || '.jpg', g - 1 FROM generate_series(1, 6) g;
SELECT FROM pg_temp.ok(
  pg_temp.fails($$INSERT INTO public.profile_photos (user_id, photo_url) VALUES ('aaaaaaaa-0000-0000-0000-000000024001', 'https://img.test/a7.jpg')$$),
  'photos: six at most, for everyone');
INSERT INTO public.profile_photos (user_id, photo_url) VALUES (:E, 'https://img.test/e1.jpg');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 6, 'photos: the owner sees theirs');
UPDATE profile_photos SET alt_text = 'At the beach' WHERE photo_url = 'https://img.test/a1.jpg';
SELECT FROM pg_temp.ok(
  (SELECT alt_text FROM profile_photos WHERE photo_url = 'https://img.test/a1.jpg') = 'At the beach',
  'photos: the owner adds alt text');
SELECT FROM pg_temp.ok(
  pg_temp.fails($$UPDATE profile_photos SET photo_url = 'https://evil.example/x.jpg' WHERE photo_url = 'https://img.test/a1.jpg'$$),
  'photos: the URL can''t be changed');
SELECT FROM pg_temp.ok(
  pg_temp.fails($$UPDATE profile_photos SET alt_text = repeat('x', 1001) WHERE photo_url = 'https://img.test/a1.jpg'$$),
  'photos: alt text has a limit');
SELECT public.reorder_profile_photos(ARRAY(
  SELECT id FROM profile_photos WHERE user_id = :A ORDER BY display_order DESC));
SELECT FROM pg_temp.ok(
  (SELECT photo_url FROM profile_photos WHERE user_id = :A ORDER BY display_order LIMIT 1) = 'https://img.test/a6.jpg',
  'photos: reordered');
SELECT FROM pg_temp.ok(
  pg_temp.fails($$SELECT public.reorder_profile_photos(ARRAY(SELECT id FROM profile_photos WHERE user_id = 'aaaaaaaa-0000-0000-0000-000000024001' LIMIT 3))$$),
  'photos: an order must list every photo');

SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 6, 'photos: anyone sees a public profile''s photos');
UPDATE profile_photos SET alt_text = 'hacked' WHERE user_id = :A;
DELETE FROM profile_photos WHERE user_id = :A;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_photos WHERE user_id = :A AND alt_text IS DISTINCT FROM 'hacked') = 6,
  'photos: nobody else changes or deletes them');

SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0, 'photos: hidden across a block');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :E) = 0, 'photos: hidden while the account is suspended');
SELECT pg_temp.as_user(:F);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :E) = 1, 'photos: staff still see them');
RESET ROLE;

UPDATE public.profile_private SET settings = settings || '{"make_profile_private": true}'::jsonb WHERE user_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 6, 'photos: a private profile shows to people who follow it');
RESET ROLE;
DELETE FROM public.follows WHERE follower_id = :B AND following_id = :A;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 0, 'photos: and not to anyone else');
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 6, 'photos: a follower still sees them');
SELECT pg_temp.as_user(:A);
DELETE FROM profile_photos WHERE photo_url = 'https://img.test/a6.jpg';
SELECT FROM pg_temp.ok((SELECT count(*) FROM profile_photos WHERE user_id = :A) = 5, 'photos: the owner deletes one');
RESET ROLE;
UPDATE public.profile_private SET settings = settings - 'make_profile_private' WHERE user_id = :A;
INSERT INTO public.follows (follower_id, following_id) VALUES (:B, :A);

-- A moderator removes a reported photo (migration 004's remover).
SET ROLE service_role;
INSERT INTO public.images_moderation (image_url, uploaded_by, reported_by, reason)
VALUES ('https://img.test/a5.jpg', :A, :B, 'Profile photo: Nudity or sexual content');
SELECT public.remove_flagged_image(:F, (SELECT id FROM images_moderation WHERE image_url = 'https://img.test/a5.jpg'), 'Breaks the photo rules');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM profile_photos WHERE photo_url = 'https://img.test/a5.jpg'), 'photos: a moderator removes a reported photo');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 2. Reacted tab
-- ---------------------------------------------------------------------------
SET ROLE service_role;
INSERT INTO fragments (id, user_id, content, published_at) VALUES
  (:P1, :B, '<p>ben public</p>', now() - interval '3 hours'),
  (:P2, :C, '<p>cat public</p>', now() - interval '3 hours');
INSERT INTO fragments (id, user_id, content, published_at, visibility) VALUES
  (:P3, :D, '<p>dan followers</p>', now() - interval '3 hours', 'followers');
INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key, created_at) VALUES
  (:P1, :A, 'vent.heard', now() - interval '3 minutes'),
  (:P2, :A, 'vent.heard', now() - interval '2 minutes'),
  (:P3, :A, 'vent.heard', now() - interval '1 minute');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id) FROM profile_reacted_posts(:A)) = ARRAY[:P1]::uuid[],
  'reacted: your own list (no posts by someone you blocked; a followers-only post you can''t see)');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(public.reacted_posts_shown(:A), 'reacted: shown by default');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id ORDER BY reacted_at DESC) FROM profile_reacted_posts(:A)) = ARRAY[:P3, :P2, :P1]::uuid[],
  'reacted: visible to others by default, with the posts they may see (B follows D)');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id) FROM profile_reacted_posts(:A, (SELECT reacted_at FROM profile_reacted_posts(:A) LIMIT 1), :P3, 5)) = ARRAY[:P2, :P1]::uuid[],
  'reacted: pages by cursor');
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id ORDER BY reacted_at DESC) FROM profile_reacted_posts(:A)) = ARRAY[:P3, :P2, :P1]::uuid[],
  'reacted: a follower sees it too');
RESET ROLE;
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:C, :D);
SET ROLE authenticated;
SELECT pg_temp.as_user(:D);
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id ORDER BY reacted_at DESC) FROM profile_reacted_posts(:A)) = ARRAY[:P3, :P1]::uuid[],
  'reacted: never a post by someone either side blocked');
RESET ROLE;
DELETE FROM public.blocked_users WHERE blocker_id = :C AND blocked_id = :D;
SET ROLE authenticated;
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM profile_reacted_posts(:A)), 'reacted: nothing across a block');
SELECT pg_temp.as_user(:A);
UPDATE profile_private SET settings = settings || '{"show_reacted_posts": false}'::jsonb WHERE user_id = :A;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(NOT public.reacted_posts_shown(:A), 'reacted: switched off');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM profile_reacted_posts(:A)), 'reacted: off means nobody else gets the list');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM profile_reacted_posts(:A)), 'reacted: you still see yours');
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM my_reacted_posts()), 'reacted: my_reacted_posts still works');
RESET ROLE;
SET ROLE anon;
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT * FROM public.profile_reacted_posts('aaaaaaaa-0000-0000-0000-000000024001')$$), 'reacted: not for signed-out callers');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3. Leaving a group: A started it with B and D (both accepted); a 1:1 A-B.
-- ---------------------------------------------------------------------------
INSERT INTO conversations (id, is_group, title, initiated_by) VALUES (:G1, true, 'Book club', :A), (:DM, false, NULL, :A);
INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES
  (:G1, :A, 'accepted'), (:G1, :B, 'accepted'), (:G1, :D, 'accepted'),
  (:DM, :A, 'accepted'), (:DM, :B, 'accepted');
SET ROLE service_role;
INSERT INTO messages (conversation_id, sender_id, content) VALUES (:G1, :B, 'hello all');
RESET ROLE;
INSERT INTO muted_conversations (user_id, conversation_id) VALUES (:A, :G1);

SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.leave_group('c4c4c4c4-0000-0000-0000-000000024002')$$), 'leave: a 1:1 can''t be left (it keeps Delete)');
SELECT FROM pg_temp.ok(public.leave_group(:G1), 'leave: A leaves the group they started');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM conversations WHERE id = :G1), 'leave: the group is gone from their inbox (even as its creator)');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G1), 'leave: and its messages');
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM conversation_participants WHERE conversation_id = :G1), 'leave: and its members');
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.leave_group('c4c4c4c4-0000-0000-0000-000000024001')$$), 'leave: twice is an error');
SELECT pg_temp.fails($$UPDATE conversation_participants SET status = 'accepted' WHERE conversation_id = 'c4c4c4c4-0000-0000-0000-000000024001' AND user_id = 'aaaaaaaa-0000-0000-0000-000000024001'$$);
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT status FROM public.conversation_participants WHERE conversation_id = :G1 AND user_id = :A) = 'left',
  'leave: they can''t put themselves back');
SET ROLE authenticated;
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c4c4c4c4-0000-0000-0000-000000024001', 'aaaaaaaa-0000-0000-0000-000000024001')$$), 'leave: nor invite themselves back');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  (SELECT content FROM messages WHERE conversation_id = :G1 AND message_type = 'system' AND sender_id = :A) = 'left',
  'leave: the others get the notice');
SELECT FROM pg_temp.ok((SELECT last_message_preview FROM conversations WHERE id = :G1) = 'Ada left', 'leave: the inbox preview says "<name> left"');
SELECT FROM pg_temp.ok(
  (SELECT status FROM conversation_participants WHERE conversation_id = :G1 AND user_id = :A) = 'left',
  'leave: they show as left to the others');
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT status FROM conversation_participants WHERE conversation_id = :G1 AND user_id = :A) = 'left'
  AND NOT EXISTS (SELECT 1 FROM muted_conversations WHERE user_id = :A AND conversation_id = :G1),
  'leave: their row stays as left and their mute goes');

-- A block between the leaver and someone still there doesn't stop the group.
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (:D, :A);
SET ROLE service_role;
INSERT INTO messages (conversation_id, sender_id, content) VALUES (:G1, :D, 'still talking');
SELECT FROM pg_temp.ok(true, 'leave: a member who left doesn''t trip the block guard');
RESET ROLE;
DELETE FROM public.blocked_users WHERE blocker_id = :D AND blocked_id = :A;

-- Rejoining only by a new invite they accept (A follows B, so a new
-- person would be accepted straight away; someone who left never is).
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(public.invite_to_group(:G1, :A) = 'pending', 'rejoin: someone who left comes back as a pending invite');
SELECT pg_temp.as_user(:A);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G1), 'rejoin: nothing to read until they accept');
SELECT FROM pg_temp.ok(
  (SELECT member_ids FROM get_my_group_requests() WHERE conversation_id = :G1) @> ARRAY[:B, :D]::uuid[],
  'rejoin: the invite lists the members');
UPDATE conversation_participants SET status = 'accepted' WHERE conversation_id = :G1 AND user_id = :A;
SELECT FROM pg_temp.ok(EXISTS (SELECT 1 FROM messages WHERE conversation_id = :G1), 'rejoin: accepted, they read the group again');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c4c4c4c4-0000-0000-0000-000000024001', 'aaaaaaaa-0000-0000-0000-000000024003')$$), 'invite: runs the usual message rules (C only takes messages from people they follow)');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(pg_temp.fails($$SELECT public.invite_to_group('c4c4c4c4-0000-0000-0000-000000024001', 'aaaaaaaa-0000-0000-0000-000000024003')$$), 'invite: only members invite');
RESET ROLE;

-- Clean up
DELETE FROM public.conversations WHERE id IN (:G1, :DM);
DELETE FROM public.fragment_reactions WHERE user_id = :A;
DELETE FROM public.fragments WHERE id IN (:P1, :P2, :P3);
DELETE FROM public.images_moderation WHERE image_url LIKE 'https://img.test/%';
DELETE FROM public.moderation_audit_log WHERE actor_id = :F;
DELETE FROM public.profile_photos WHERE user_id IN (:A, :E);
DELETE FROM public.profiles WHERE id IN (:A, :B, :C, :D, :E, :F);
DELETE FROM auth.users WHERE id IN (:A, :B, :C, :D, :E, :F);
