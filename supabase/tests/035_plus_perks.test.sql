-- Tests for supabase/migrations/035_plus_perks.sql (G.1). Run by
-- scripts/test-db.sh after 035 has been applied twice.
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

\set A '''aaaaaaaa-0000-0000-0000-000000995001'''
\set B '''aaaaaaaa-0000-0000-0000-000000995002'''
\set S '''aaaaaaaa-0000-0000-0000-000000995003'''
\set K '''d3d3d3d3-0000-0000-0000-000000995001'''
\set K2 '''d3d3d3d3-0000-0000-0000-000000995002'''
\set ST '''59595959-0000-0000-0000-000000995001'''

INSERT INTO auth.users (id, email) VALUES (:A, 'ada35g@test.local'), (:B, 'ben35g@test.local'), (:S, 'sam35g@test.local');
INSERT INTO public.profiles (id, username, is_admin) VALUES (:A, 'ada35g', false), (:B, 'ben35g', false), (:S, 'sam35g', true);
INSERT INTO public.profile_private (user_id) VALUES (:A), (:B), (:S) ON CONFLICT (user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE') AND has_function_privilege('service_role', f, 'EXECUTE'))
     FROM unnest(ARRAY['anon', 'authenticated']) r,
          unnest(ARRAY['public.grant_plus(uuid,uuid,timestamptz,text)', 'public.remove_plus(uuid,uuid,text)',
                       'public.end_plus_grants(uuid)', 'public.pin_post(uuid,uuid)', 'public.story_stats(uuid,uuid)',
                       'public.due_scheduled_posts(integer)', 'public.release_scheduled_post(uuid,integer,boolean)',
                       'public.unschedule_posts_of(uuid,uuid,text)']) f),
  'the new functions are the server''s only');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) r,
                            unnest(ARRAY['pinned_posts', 'saved_collections', 'saved_collection_items']) t,
                            unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) p
               WHERE has_table_privilege(r, 'public.' || t, p))
  AND NOT has_table_privilege('anon', 'public.saved_collections', 'SELECT'),
  'the new tables can''t be written by clients');

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
SET ROLE service_role;
SELECT FROM pg_temp.ok(NOT public.is_supporter(:A), 'not a supporter to start with');
SELECT public.grant_plus(:S, :A, now() + interval '1 month', 'thanks');
SELECT FROM pg_temp.ok(public.is_supporter(:A), 'a grant makes a supporter');
SELECT public.grant_plus(:S, :A, NULL, NULL);
SELECT FROM pg_temp.ok(
  (SELECT count(*) = 1 AND bool_and(current_period_end IS NULL) FROM subscriptions WHERE profile_id = :A AND status = 'active'),
  'granting again replaces the grant (no end now)');
SELECT FROM pg_temp.ok(
  (SELECT array_agg((metadata->>'replaced')::boolean ORDER BY metadata->>'replaced') = ARRAY[false, true]
          AND bool_and(actor_id = :S)
     FROM moderation_audit_log WHERE target_id = :A AND action = 'plus.grant'),
  'both are in the audit log');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('SELECT public.grant_plus(%L, %L, now() - interval ''1 day'', NULL)', :S, :A)) = '22023'
  AND pg_temp.fails(format('SELECT public.grant_plus(%L, gen_random_uuid(), NULL, NULL)', :S)) = 'P0002'
  AND pg_temp.fails(format('SELECT public.grant_plus(%L, public.anonymous_user_id(), NULL, NULL)', :S)) = '22023',
  'refused: an end in the past, nobody, the Anonymous placeholder');
SELECT FROM pg_temp.ok(public.remove_plus(:S, :A, 'mistake'), 'removed');
SELECT FROM pg_temp.ok(NOT public.is_supporter(:A), '...and not a supporter any more');
SELECT FROM pg_temp.ok(NOT public.remove_plus(:S, :A, 'again')
  AND (SELECT count(*) = 1 FROM moderation_audit_log WHERE target_id = :A AND action = 'plus.remove'),
  'nothing to remove: false, and not logged');
INSERT INTO subscription_packages (id, name, display_name, price_aud_cents)
  VALUES ('b0b0b0b0-0000-0000-0000-000000995001', 'p35', 'P35', 249);
INSERT INTO subscriptions (profile_id, package_id, status, current_period_end, stripe_subscription_id)
  VALUES (:A, 'b0b0b0b0-0000-0000-0000-000000995001', 'active', now() + interval '1 month', 'sub_35');
SELECT FROM pg_temp.ok(NOT public.remove_plus(:S, :A, NULL) AND public.is_supporter(:A), 'a paid subscription is never touched');
DELETE FROM subscriptions WHERE profile_id = :A;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO subscriptions (profile_id, stripe_subscription_id) VALUES (%L, ''x'')', :A)) = '23514',
  'a paid subscription needs its plan');

-- ---------------------------------------------------------------------------
-- Pins
-- ---------------------------------------------------------------------------
INSERT INTO fragments (id, user_id, content, published_at, visibility, is_draft, is_anonymous)
SELECT ('f3f3f3f3-0000-0000-0000-00000099500' || n)::uuid, CASE WHEN n = 7 THEN :B ELSE :A END::uuid, '<p>p</p>',
       CASE WHEN n <> 6 THEN now() END, CASE n WHEN 5 THEN 'followers' ELSE 'public' END, n = 6, n = 8
  FROM generate_series(1, 8) n;
\set P1 '''f3f3f3f3-0000-0000-0000-000000995001'''
\set P2 '''f3f3f3f3-0000-0000-0000-000000995002'''
\set P3 '''f3f3f3f3-0000-0000-0000-000000995003'''
\set P4 '''f3f3f3f3-0000-0000-0000-000000995004'''
SELECT FROM pg_temp.ok(public.pin_post(:A, :P1) = 'plus_required', 'pins: supporters only, in the database too');
SELECT public.grant_plus(:S, :A, NULL, NULL);
SELECT FROM pg_temp.ok(
  (SELECT bool_and(public.pin_post(:A, ('f3f3f3f3-0000-0000-0000-00000099500' || n)::uuid) = 'not_allowed') FROM generate_series(5, 8) n),
  'pins: not a followers-only post, a draft, someone else''s or an anonymous one');
SELECT FROM pg_temp.ok(
  public.pin_post(:A, :P1) = 'pinned' AND public.pin_post(:A, :P2) = 'pinned' AND public.pin_post(:A, :P3) = 'pinned'
  AND public.pin_post(:A, :P4) = 'full' AND public.pin_post(:A, :P1) = 'pinned', 'pins: up to 3');
UPDATE fragments SET visibility = 'followers' WHERE id = :P1;
UPDATE fragments SET deleted_at = now() WHERE id = :P2;
UPDATE fragments SET content = '<p>edited</p>' WHERE id = :P3;
SELECT FROM pg_temp.ok((SELECT array_agg(fragment_id) = ARRAY[:P3]::uuid[] FROM pinned_posts WHERE user_id = :A),
  'pins: gone when the post stops being public or is removed, kept on an edit');

-- ---------------------------------------------------------------------------
-- Collections
-- ---------------------------------------------------------------------------
INSERT INTO saved_fragments (user_id, fragment_id) VALUES (:A, :P3), (:B, :P4);
INSERT INTO saved_collections (id, user_id, name) VALUES ('c0c0c0c0-0000-0000-0000-000000995001', :A, 'Rainy days');
INSERT INTO saved_collection_items (collection_id, user_id, fragment_id) VALUES ('c0c0c0c0-0000-0000-0000-000000995001', :A, :P3);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format('INSERT INTO saved_collections (user_id, name) VALUES (%L, ''RAINY days'')', :A)) = '23505'
  AND pg_temp.fails(format('INSERT INTO saved_collection_items (collection_id, user_id, fragment_id) VALUES (''c0c0c0c0-0000-0000-0000-000000995001'', %L, %L)', :B, :P4)) = '23503'
  AND pg_temp.fails(format('INSERT INTO saved_collection_items (collection_id, user_id, fragment_id) VALUES (''c0c0c0c0-0000-0000-0000-000000995001'', %L, %L)', :A, :P4)) = '23503',
  'collections: one of each name; only your own, and only saved posts');
RESET ROLE;
SELECT pg_temp.as_user(:A);
SET ROLE authenticated;
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM saved_collections) AND (SELECT count(*) = 1 FROM saved_collection_items)
  AND (SELECT count(*) = 1 FROM pinned_posts), 'the owner reads their own');
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM saved_collections) AND NOT EXISTS (SELECT 1 FROM saved_collection_items)
  AND NOT EXISTS (SELECT 1 FROM pinned_posts), 'nobody else can');
SELECT pg_temp.as_user(:S);
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM saved_collections), 'not even staff');
RESET ROLE;
SET ROLE service_role;
SELECT public.remove_plus(:S, :A, NULL);
SELECT FROM pg_temp.ok((SELECT count(*) = 1 FROM saved_collections WHERE user_id = :A)
  AND (SELECT count(*) = 1 FROM saved_collection_items WHERE user_id = :A), 'when Ostracon+ ends, nothing is deleted');
DELETE FROM saved_fragments WHERE user_id = :A AND fragment_id = :P3;
SELECT FROM pg_temp.ok(NOT EXISTS (SELECT 1 FROM saved_collection_items WHERE user_id = :A), 'unsaving a post takes it out');

-- ---------------------------------------------------------------------------
-- Story stats
-- ---------------------------------------------------------------------------
RESET ROLE;
INSERT INTO auth.users (id, email)
SELECT ('aaaaaaaa-0000-0000-0000-0000009951' || lpad(n::text, 2, '0'))::uuid, 'r35' || n || '@test.local' FROM generate_series(1, 6) n;
INSERT INTO public.profiles (id, username)
SELECT ('aaaaaaaa-0000-0000-0000-0000009951' || lpad(n::text, 2, '0'))::uuid, 'r35_' || n FROM generate_series(1, 6) n;
SET ROLE service_role;
INSERT INTO stories (id, user_id, title) VALUES (:ST, :A, 'S35');
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, published_at)
SELECT ('f3f3f3f3-0000-0000-0000-00000099510' || n)::uuid, :A, '<p>c</p>', 'C' || n, 'story', :ST, now() FROM generate_series(1, 2) n;
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, is_draft)
VALUES ('f3f3f3f3-0000-0000-0000-000000995103', :A, '<p>c</p>', 'draft', 'story', :ST, true);
-- Everyone opens chapter 1; four go on to 2. The author reads both.
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id)
SELECT p.id, 'f3f3f3f3-0000-0000-0000-000000995101', :ST FROM profiles p WHERE p.username LIKE 'r35\_%' OR p.id = :A;
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id)
SELECT p.id, 'f3f3f3f3-0000-0000-0000-000000995102', :ST FROM profiles p
 WHERE p.username IN ('r35_1', 'r35_2', 'r35_3', 'r35_4') OR p.id = :A;
INSERT INTO story_follows (user_id, story_id) SELECT p.id, :ST FROM profiles p WHERE p.username IN ('r35_1', 'r35_2', 'r35_3', 'r35_4');
SELECT FROM pg_temp.ok(
  public.story_stats(:ST, :A) = jsonb_build_object(
    'readers', 6, 'followers', NULL, 'finished', NULL, 'completion', NULL,
    'chapters', jsonb_build_array(
      jsonb_build_object('id', 'f3f3f3f3-0000-0000-0000-000000995101', 'title', 'C1', 'number', 1, 'readers', 6),
      jsonb_build_object('id', 'f3f3f3f3-0000-0000-0000-000000995102', 'title', 'C2', 'number', 2, 'readers', NULL))),
  'stats: 6 readers; under 5 is null everywhere, the author isn''t counted, drafts aren''t listed');
INSERT INTO story_chapter_reads (user_id, fragment_id, story_id)
SELECT p.id, 'f3f3f3f3-0000-0000-0000-000000995102', :ST FROM profiles p WHERE p.username = 'r35_5';
INSERT INTO story_follows (user_id, story_id) SELECT p.id, :ST FROM profiles p WHERE p.username = 'r35_5';
SELECT FROM pg_temp.ok(
  (SELECT s->>'followers' = '5' AND s->>'finished' = '5' AND s->>'completion' = '83' AND s->'chapters'->1->>'readers' = '5'
     FROM public.story_stats(:ST, :A) s),
  'stats: from 5 up they show');
SELECT FROM pg_temp.ok(public.story_stats(:ST, :B) IS NULL AND public.story_stats(gen_random_uuid(), :A) IS NULL,
  'stats: only for the story''s author');

-- ---------------------------------------------------------------------------
-- Scheduled posts: held writers
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.rev(p_post uuid) RETURNS integer LANGUAGE sql AS $$ SELECT revision FROM fragments WHERE id = p_post $$;
\set D1 '''f3f3f3f3-0000-0000-0000-000000995201'''
\set D2 '''f3f3f3f3-0000-0000-0000-000000995202'''
\set D3 '''f3f3f3f3-0000-0000-0000-000000995203'''
\set D4 '''f3f3f3f3-0000-0000-0000-000000995204'''
\set D5 '''f3f3f3f3-0000-0000-0000-000000995205'''
\set D6 '''f3f3f3f3-0000-0000-0000-000000995206'''
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for) VALUES
  (:D1, :B, '<p>due</p>', true, now() - interval '1 minute'),
  (:D2, :B, '<p>later</p>', true, now() + interval '1 day');
SELECT public.set_account_status(:S, :B, 'suspended', 'test', NULL, '{}', now() + interval '1 day');
SELECT FROM pg_temp.ok(
  public.release_scheduled_post(:D1, pg_temp.rev(:D1), false) = 'held'
  AND NOT EXISTS (SELECT 1 FROM due_scheduled_posts(200) d WHERE d.user_id = :B)
  AND (SELECT is_draft AND scheduled_for IS NOT NULL FROM fragments WHERE id = :D1)
  AND NOT EXISTS (SELECT 1 FROM notifications WHERE fragment_id = :D1),
  'suspended: held, still scheduled, nobody told');
UPDATE profiles SET suspended_until = now() - interval '1 second' WHERE id = :B;
SELECT FROM pg_temp.ok(
  EXISTS (SELECT 1 FROM due_scheduled_posts(200) d WHERE d.id = :D1)
  AND public.release_scheduled_post(:D1, pg_temp.rev(:D1), false) = 'published',
  'the suspension has ended: it goes up');
UPDATE fragments SET is_draft = true, scheduled_for = now() - interval '1 minute' WHERE id = :D1;
SELECT public.set_account_status(:S, :B, 'banned', 'test');
SELECT FROM pg_temp.ok(public.release_scheduled_post(:D1, pg_temp.rev(:D1), false) = 'held', 'banned: held too');
SELECT FROM pg_temp.ok(public.unschedule_posts_of(:S, :B, 'spam') = 2, 'staff move what they''ve scheduled to drafts');
SELECT FROM pg_temp.ok(
  NOT EXISTS (SELECT 1 FROM fragments WHERE user_id = :B AND scheduled_for IS NOT NULL)
  AND (SELECT is_draft FROM fragments WHERE id = :D2)
  AND (SELECT metadata->>'count' = '2' AND actor_id = :S FROM moderation_audit_log WHERE target_id = :B AND action = 'posts.unschedule')
  AND (SELECT count(*) = 1 FROM notifications WHERE user_id = :B AND type = 'moderation_action'),
  '...logged, and the writer is told once');
SELECT FROM pg_temp.ok(public.unschedule_posts_of(:S, :B, 'again') = 0
  AND (SELECT count(*) = 1 FROM moderation_audit_log WHERE target_id = :B AND action = 'posts.unschedule'),
  'nothing scheduled: nothing logged');

-- ---------------------------------------------------------------------------
-- Scheduled posts: a deleted community
-- ---------------------------------------------------------------------------
INSERT INTO communities (id, name, display_name) VALUES (:K, 'k35g', 'K'), (:K2, 'k35b', 'K2');
UPDATE stories SET community_id = :K WHERE id = :ST;
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for, community_id) VALUES
  (:D3, :A, '<p>in it</p>', true, now() + interval '1 day', :K),
  (:D4, :A, '<p>in another</p>', true, now() + interval '1 day', :K2);
INSERT INTO fragments (id, user_id, content, title, post_type, story_id, is_draft, scheduled_for) VALUES
  (:D5, :A, '<p>chapter</p>', 'C', 'story', :ST, true, now() + interval '1 day');
INSERT INTO fragments (id, user_id, content, is_draft, scheduled_for, community_id, deleted_at) VALUES
  (:D6, :A, '<p>removed</p>', true, now() + interval '1 day', :K, now());
DELETE FROM communities WHERE id = :K;
SELECT FROM pg_temp.ok(
  (SELECT bool_and(is_draft AND scheduled_for IS NULL AND published_at IS NULL AND community_id IS NULL)
     FROM fragments WHERE id IN (:D3, :D5, :D6))
  AND (SELECT scheduled_for IS NOT NULL FROM fragments WHERE id = :D4),
  'community deleted: its scheduled posts and chapters are drafts, others aren''t touched');
SELECT FROM pg_temp.ok(
  (SELECT array_agg(fragment_id ORDER BY fragment_id) = ARRAY[:D3, :D5]::uuid[] FROM notifications
    WHERE user_id = :A AND type = 'scheduled_community_deleted'),
  'their writer is told about each (not about a removed one)');
RESET ROLE;
