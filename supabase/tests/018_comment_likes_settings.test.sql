-- Tests for supabase/migrations/018_comment_likes_settings.sql. Run by
-- scripts/test-db.sh after 018 has been applied twice.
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

\set LIKE '''daa3148f-b839-4a06-8bb8-319bfe14a5cd'''
\set A '''aaaaaaaa-0000-0000-0000-000000018001'''
\set B '''aaaaaaaa-0000-0000-0000-000000018002'''
\set C '''aaaaaaaa-0000-0000-0000-000000018003'''
\set POST '''f8f8f8f8-0000-0000-0000-000000018001'''
\set CMT '''c8c8c8c8-0000-0000-0000-000000018001'''
\set PRE_B '''aaaaaaaa-0000-0000-0000-000000018aa2'''
\set PRE_CMT '''c8c8c8c8-0000-0000-0000-000000018aa1'''

-- ---------------------------------------------------------------------------
-- Existing data (fixture from 018_comment_likes_settings.pre.sql)
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM comment_reactions WHERE comment_id = :PRE_CMT AND user_id = :PRE_B) = 1,
  'existing: comment likes are kept');
SELECT FROM pg_temp.ok(
  (SELECT settings = '{"date_of_birth": "1990-01-01", "blur_sensitive_content": false, "allow_messages": "everyone"}'::jsonb
     FROM profile_private WHERE user_id = :PRE_B),
  'existing: stored settings are untouched');

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  NOT has_table_privilege('authenticated', 'public.comment_reactions', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.comment_reactions', 'DELETE')
  AND NOT has_table_privilege('authenticated', 'public.comment_reactions', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.comment_reactions', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.comment_reactions', 'DELETE')
  AND has_table_privilege('authenticated', 'public.comment_reactions', 'SELECT')
  AND has_table_privilege('service_role', 'public.comment_reactions', 'INSERT')
  AND has_table_privilege('service_role', 'public.comment_reactions', 'DELETE'),
  'schema: clients can only read comment_reactions; the service role writes');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'comment_reactions'
     AND cmd IN ('INSERT', 'DELETE')) = 0,
  'schema: the client insert and delete policies are gone');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.profile_private'::regclass
     AND NOT tgisinternal AND tgname = 'trg_profile_private_guard') = 1,
  'schema: the profile_private guard exists once (after two runs)');

-- ---------------------------------------------------------------------------
-- settings_key_is_server_only()
-- ---------------------------------------------------------------------------
SELECT FROM pg_temp.ok(
  settings_key_is_server_only('allow_sensitive_content')
  AND settings_key_is_server_only('show_nsfw')
  AND settings_key_is_server_only('date_of_birth')
  AND settings_key_is_server_only('age_verified')
  AND settings_key_is_server_only('age_gate')
  AND settings_key_is_server_only('account_status')
  AND settings_key_is_server_only('stripe_customer_id')
  AND settings_key_is_server_only('is_supporter')
  AND settings_key_is_server_only('plus_tier')
  AND settings_key_is_server_only('moderation_note'),
  'keys: the NSFW opt-in, age, moderation, billing and Ostracon+ keys are server-only');
SELECT FROM pg_temp.ok(
  NOT settings_key_is_server_only('blur_sensitive_content')
  AND NOT settings_key_is_server_only('expand_content_warnings')
  AND NOT settings_key_is_server_only('content_tag_blocklist')
  AND NOT settings_key_is_server_only('content_tag_mutelist')
  AND NOT settings_key_is_server_only('make_profile_private')
  AND NOT settings_key_is_server_only('allow_messages')
  AND NOT settings_key_is_server_only('email_notifications')
  AND NOT settings_key_is_server_only('push_notifications')
  AND NOT settings_key_is_server_only('email_digest_frequency')
  AND NOT settings_key_is_server_only('_version')
  AND NOT settings_key_is_server_only('pages')
  AND NOT settings_key_is_server_only('ageless'),
  'keys: ordinary preferences are not');

-- ---------------------------------------------------------------------------
-- Comment likes
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  (:A, 'ada18@test.local'), (:B, 'ben18@test.local'), (:C, 'cat18@test.local');
INSERT INTO public.profiles (id, username) VALUES (:A, 'ada18'), (:B, 'ben18'), (:C, 'cat18');
INSERT INTO fragments (id, user_id, content, published_at) VALUES (:POST, :A, '<p>post</p>', now());
INSERT INTO fragment_comments (id, fragment_id, user_id, content) VALUES (:CMT, :POST, :A, 'comment');
INSERT INTO comment_reactions (comment_id, user_id, type) VALUES (:CMT, :C, :LIKE);

SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO comment_reactions (comment_id, user_id, type) VALUES (%L, %L, %L)$q$,
    :CMT, :B, :LIKE)) = '42501',
  'likes: a signed-in client can''t insert a like');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$DELETE FROM comment_reactions WHERE comment_id = %L AND user_id = %L$q$, :CMT, :C)) = '42501',
  'likes: a signed-in client can''t delete its own like');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE comment_reactions SET comment_id = comment_id WHERE user_id = %L$q$, :C)) = '42501',
  'likes: or update one');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM comment_reactions WHERE comment_id = :CMT) = 1,
  'likes: signed-in users still read them');
RESET ROLE;

SET ROLE anon;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO comment_reactions (comment_id, user_id, type) VALUES (%L, %L, %L)$q$,
    :CMT, :B, :LIKE)) = '42501',
  'likes: anon can''t insert either');
RESET ROLE;

-- The server (service role) likes for the user, and the like still allows
-- the comment_reaction notification, sent as the user.
SET ROLE service_role;
INSERT INTO comment_reactions (comment_id, user_id, type) VALUES (:CMT, :B, :LIKE);
RESET ROLE;
SET ROLE authenticated;
SELECT pg_temp.as_user(:B);
SELECT create_notification(:A, 'comment_reaction', :POST, :CMT) AS nid \gset
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT user_id = :A AND actor_id = :B AND type = 'comment_reaction' FROM notifications WHERE id = :'nid'),
  'likes: a like written by the server still notifies the comment''s author');
SET ROLE service_role;
DELETE FROM comment_reactions WHERE comment_id = :CMT AND user_id = :B;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM comment_reactions WHERE comment_id = :CMT AND user_id = :B) = 0,
  'likes: the service role unlikes');

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
SET ROLE authenticated;

-- A new row (upsert) with ordinary preferences: fine.
SELECT pg_temp.as_user(:B);
INSERT INTO profile_private (user_id, settings)
  VALUES (:B, '{"blur_sensitive_content": false, "push_notifications": {"replies": false}}')
  ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings;
SELECT FROM pg_temp.ok(
  (SELECT settings ->> 'blur_sensitive_content' = 'false' FROM profile_private WHERE user_id = :B),
  'settings: a new row with preferences is saved');

-- Changing preferences: fine, by update and by upsert.
UPDATE profile_private SET settings = settings || '{"allow_messages": "none", "email_digest_frequency": "weekly"}'
  WHERE user_id = :B;
INSERT INTO profile_private (user_id, settings)
  VALUES (:B, '{"blur_sensitive_content": true, "allow_messages": "none", "content_tag_blocklist": ["gore"]}')
  ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings;
SELECT FROM pg_temp.ok(
  (SELECT settings = '{"blur_sensitive_content": true, "allow_messages": "none", "content_tag_blocklist": ["gore"]}'::jsonb
     FROM profile_private WHERE user_id = :B),
  'settings: preferences change by update and upsert');

-- Adding a server-only key: refused, by update, upsert and a new row.
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"allow_sensitive_content": true}' WHERE user_id = %L$q$, :B)) = '42501',
  'settings: adding the old NSFW switch is refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO profile_private (user_id, settings) VALUES (%L, '{"show_nsfw": true}')
    ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings$q$, :B)) = '42501',
  'settings: upserting show_nsfw into settings is refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"date_of_birth": "1970-01-01"}' WHERE user_id = %L$q$, :B)) = '42501',
  'settings: adding a date of birth is refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"is_supporter": true}' WHERE user_id = %L$q$, :B)) = '42501'
  AND pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"plus_until": "2099-01-01"}' WHERE user_id = %L$q$, :B)) = '42501'
  AND pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"account_status": "active"}' WHERE user_id = %L$q$, :B)) = '42501'
  AND pg_temp.fails(format($q$UPDATE profile_private SET settings = settings || '{"stripe_customer_id": "cus_x"}' WHERE user_id = %L$q$, :B)) = '42501',
  'settings: Ostracon+, moderation and billing keys are refused');
SELECT pg_temp.as_user(:C);
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO profile_private (user_id, settings) VALUES (%L, '{"age_verified": true}')$q$, :C)) = '42501',
  'settings: a new row with a server-only key is refused');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$INSERT INTO profile_private (user_id, settings) VALUES (%L, '[1, 2]')$q$, :C)) = '22023'
  AND pg_temp.fails(format($q$INSERT INTO profile_private (user_id, settings) VALUES (%L, '"x"')$q$, :C)) = '22023',
  'settings: must be a JSON object');
SELECT FROM pg_temp.ok(
  (SELECT count(*) FROM profile_private WHERE user_id = :C) = 0,
  'settings: nothing was written for refused rows');

-- A stored server-only key (fixture): sending it back unchanged is fine,
-- changing it is refused, dropping it is fine.
SELECT pg_temp.as_user(:PRE_B);
INSERT INTO profile_private (user_id, settings)
  VALUES (:PRE_B, '{"date_of_birth": "1990-01-01", "blur_sensitive_content": true, "allow_messages": "everyone"}')
  ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings;
SELECT FROM pg_temp.ok(
  (SELECT settings ->> 'blur_sensitive_content' = 'true' FROM profile_private WHERE user_id = :PRE_B),
  'settings: a stored server-only key sent back unchanged doesn''t block a save');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET settings = jsonb_set(settings, '{date_of_birth}', '"2015-01-01"') WHERE user_id = %L$q$, :PRE_B)) = '42501',
  'settings: changing a stored server-only key is refused');
UPDATE profile_private SET settings = settings - 'date_of_birth' WHERE user_id = :PRE_B;
SELECT FROM pg_temp.ok(
  (SELECT NOT settings ? 'date_of_birth' FROM profile_private WHERE user_id = :PRE_B),
  'settings: dropping a server-only key is fine');

-- Other columns still work, with the settings guard in place.
UPDATE profile_private SET feed_tab = 'discover' WHERE user_id = :PRE_B;
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET show_nsfw = true WHERE user_id = %L$q$, :PRE_B)) = '42501',
  'settings: show_nsfw itself is still server-only');
SELECT FROM pg_temp.ok(
  pg_temp.fails(format($q$UPDATE profile_private SET date_of_birth = '1980-01-01' WHERE user_id = %L$q$, :PRE_B)) = '42501',
  'settings: date of birth still can''t be changed once set');
SELECT pg_temp.as_user(:C);
INSERT INTO profile_private (user_id, date_of_birth) VALUES (:C, '1985-05-05')
  ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth;
SELECT FROM pg_temp.ok(
  (SELECT date_of_birth = '1985-05-05' AND settings = '{}'::jsonb FROM profile_private WHERE user_id = :C),
  'settings: setting a date of birth the first time still works');
RESET ROLE;

-- The server (service role) can write any key.
SET ROLE service_role;
UPDATE profile_private SET settings = settings || '{"is_supporter": true}' WHERE user_id = :C;
RESET ROLE;
SELECT FROM pg_temp.ok(
  (SELECT settings ->> 'is_supporter' = 'true' FROM profile_private WHERE user_id = :C),
  'settings: the service role writes server-only keys');
