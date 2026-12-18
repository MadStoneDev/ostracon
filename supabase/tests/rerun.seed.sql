-- Between the two runs of a migration (scripts/test-db.sh, `twice`): a
-- little real data of each kind, and a fingerprint of every table.
-- rerun.check.sql, after the second run, makes sure not a row has changed.
\set ON_ERROR_STOP on
\set QUIET on
INSERT INTO auth.users (id, email) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'rerun-a@test.local'), ('eeeeeeee-0000-0000-0000-000000000002', 'rerun-b@test.local');
INSERT INTO public.profiles (id, username) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', 'rerun_a'), ('eeeeeeee-0000-0000-0000-000000000002', 'rerun_b');
INSERT INTO public.profile_private (user_id, settings) VALUES
  ('eeeeeeee-0000-0000-0000-000000000001', '{"allow_messages": "everyone"}')
  ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings;
INSERT INTO public.follows (follower_id, following_id) VALUES
  ('eeeeeeee-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000001');
INSERT INTO public.fragments (id, user_id, content, published_at, is_anonymous, is_draft) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000f1', 'eeeeeeee-0000-0000-0000-000000000001', '<p>one</p>', now() - interval '1 hour', false, false),
  ('eeeeeeee-0000-0000-0000-0000000000f2', 'eeeeeeee-0000-0000-0000-000000000001', '<p>anonymous</p>', now() - interval '1 hour', true, false),
  ('eeeeeeee-0000-0000-0000-0000000000f3', 'eeeeeeee-0000-0000-0000-000000000001', '<p>draft</p>', NULL, false, true);
INSERT INTO public.fragments (id, user_id, content, published_at, quote_of) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000f4', 'eeeeeeee-0000-0000-0000-000000000002', '<p>a quote</p>', now() - interval '30 minutes', 'eeeeeeee-0000-0000-0000-0000000000f1');
INSERT INTO public.reposts (user_id, original_fragment_id) VALUES
  ('eeeeeeee-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-0000000000f1');
INSERT INTO public.saved_fragments (user_id, fragment_id) VALUES
  ('eeeeeeee-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-0000000000f1');
INSERT INTO public.fragment_comments (id, fragment_id, user_id, content) VALUES
  ('eeeeeeee-0000-0000-0000-0000000000c1', 'eeeeeeee-0000-0000-0000-0000000000f1', 'eeeeeeee-0000-0000-0000-000000000002', 'hello'),
  ('eeeeeeee-0000-0000-0000-0000000000c2', 'eeeeeeee-0000-0000-0000-0000000000f2', 'eeeeeeee-0000-0000-0000-000000000001', 'by the writer');
-- (Keys were '<set>.<name>' before 029.)
INSERT INTO public.fragment_reactions (fragment_id, user_id, reaction_key)
SELECT f, 'eeeeeeee-0000-0000-0000-000000000002',
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'fragment_reactions' AND column_name = 'reaction_set')
            THEN 'vent.hug' ELSE 'hug' END
  FROM unnest(ARRAY['eeeeeeee-0000-0000-0000-0000000000f1', 'eeeeeeee-0000-0000-0000-0000000000f2']::uuid[]) f;
INSERT INTO public.notifications (user_id, actor_id, type, fragment_id, comment_id, reaction_key)
SELECT 'eeeeeeee-0000-0000-0000-000000000001'::uuid, 'eeeeeeee-0000-0000-0000-000000000002'::uuid, 'reaction', r.fragment_id, NULL::uuid, r.reaction_key
  FROM public.fragment_reactions r WHERE r.user_id = 'eeeeeeee-0000-0000-0000-000000000002'::uuid
UNION ALL SELECT 'eeeeeeee-0000-0000-0000-000000000001'::uuid, 'eeeeeeee-0000-0000-0000-000000000002'::uuid, t, 'eeeeeeee-0000-0000-0000-0000000000f1'::uuid, NULL, NULL
  FROM unnest(ARRAY['like', 'repost']) t
UNION ALL SELECT 'eeeeeeee-0000-0000-0000-000000000001'::uuid, 'eeeeeeee-0000-0000-0000-000000000002'::uuid, 'comment',
       'eeeeeeee-0000-0000-0000-0000000000f1'::uuid, 'eeeeeeee-0000-0000-0000-0000000000c1'::uuid, NULL
UNION ALL SELECT 'eeeeeeee-0000-0000-0000-000000000001'::uuid, NULL::uuid, 'scheduled_unpublished', 'eeeeeeee-0000-0000-0000-0000000000f3'::uuid, NULL, NULL;

CREATE SCHEMA rerun;
CREATE FUNCTION rerun.fingerprint() RETURNS TABLE (tbl text, n bigint, hash text)
LANGUAGE plpgsql AS $$
BEGIN
  FOR tbl IN SELECT c.relname FROM pg_class c
              WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' ORDER BY 1
  LOOP
    EXECUTE format('SELECT count(*), md5(COALESCE(string_agg(t::text, E''\n'' ORDER BY t::text), '''')) FROM public.%I t', tbl) INTO n, hash;
    RETURN NEXT;
  END LOOP;
END $$;
CREATE TABLE rerun.before AS SELECT * FROM rerun.fingerprint();
