-- ============================================================================
-- 029_reactions_sensitive
--
-- Phase F, prompt 32 (F.32): the reactions rework and sensitive posts.
--
--   1. One curated set of 31 emoji reactions in six groups, the same on
--      every post (the Vent, Story and After dark sets are gone). Stored by
--      stable key in fragment_reactions.reaction_key ('hug'), never as the
--      emoji: reaction_keys() lists them in picker order, reaction_group()
--      names each one's group, and the check constraint (is_reaction_key())
--      refuses anything else. Must match packages/shared/src/reactions.ts.
--      Existing reactions and reaction notifications were test data: the
--      first run deletes them (with the reaction_set column and
--      reaction_set_for()). One reaction per person per post stays (unique
--      on fragment_id, user_id since 019).
--   2. fragments.is_sensitive (default false), set by the writer on any
--      post or chapter. On a sensitive post:
--        * only Support and Relate reactions are accepted (the trigger and
--          set_fragment_reaction() refuse the rest with 22023);
--        * reposts and quotes are refused (fragment_is_repostable());
--        * it stays out of Hot (hot_candidates(), feed_hot_visible()).
--      Marking a published post sensitive removes its reactions outside
--      Support and Relate (and their notifications), its reposts (and
--      their notifications), and hides the quotes of it
--      (fragments.quote_hidden on each quote post: its card shows "This
--      post isn't available"). Turning it off later brings none of them
--      back.
--   3. fragment_reaction_summaries(ids): per post, is_sensitive, the total,
--      the top four reactions ([{key, count}], most used first, ties in
--      picker order), the caller's reaction and how many left that one
--      (viewer_count: the bar shows it when it's outside the top). The return type changed,
--      so it's dropped and made again.
--   4. The people sheet: a tab for any reaction key, and 'reactions' for
--      everyone who reacted (F.33's All tab); each row carries the person's
--      reaction key. fragment_people_counts() counts comments, reposts,
--      all reactions and each reaction someone left. fragment_people_all()
--      and fragment_people() gained a column, so they're dropped and made
--      again.
--   5. create_notification() and feed_discover(): no sets, every reaction
--      counts. Otherwise as in 011 and 010.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. The set
-- ----------------------------------------------------------------------------

-- Test data only: clear it while the old shape is still there (first run).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'fragment_reactions'
                AND column_name = 'reaction_set') THEN
    DELETE FROM public.notifications WHERE type IN ('reaction', 'like');
    DELETE FROM public.fragment_reactions;
    -- Drops idx_fragment_reactions_fragment_key with it;
    -- idx_fragment_reactions_fragment_key_recent (019) covers its lookups.
    ALTER TABLE public.fragment_reactions DROP COLUMN reaction_set;
  END IF;
END $$;

-- Every key, in picker order (packages/shared/src/reactions.ts REACTION_KEYS).
CREATE OR REPLACE FUNCTION public.reaction_keys()
RETURNS text[]
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT ARRAY[
    'hug', 'red_heart', 'white_heart', 'pray', 'muscle', 'seedling',
    'pensive', 'smiling_tear', 'cry', 'exhale', 'melting', 'hundred',
    'thumbs_up', 'raised_hands', 'clap', 'check',
    'joy', 'sweat_smile', 'rofl', 'upside_down', 'laughing', 'joy_cat',
    'open_mouth', 'mind_blown', 'eyes', 'fire', 'sparkles',
    'triumph', 'angry', 'eye_roll', 'unamused'
  ]::text[];
$$;

GRANT EXECUTE ON FUNCTION public.reaction_keys() TO anon, authenticated, service_role;

-- A key's group, or null for an unknown key.
CREATE OR REPLACE FUNCTION public.reaction_group(p_key text)
RETURNS text
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT CASE
    WHEN p_key = ANY (ARRAY['hug', 'red_heart', 'white_heart', 'pray', 'muscle', 'seedling']) THEN 'support'
    WHEN p_key = ANY (ARRAY['pensive', 'smiling_tear', 'cry', 'exhale', 'melting', 'hundred']) THEN 'relate'
    WHEN p_key = ANY (ARRAY['thumbs_up', 'raised_hands', 'clap', 'check']) THEN 'agree'
    WHEN p_key = ANY (ARRAY['joy', 'sweat_smile', 'rofl', 'upside_down', 'laughing', 'joy_cat']) THEN 'funny'
    WHEN p_key = ANY (ARRAY['open_mouth', 'mind_blown', 'eyes', 'fire', 'sparkles']) THEN 'wow'
    WHEN p_key = ANY (ARRAY['triumph', 'angry', 'eye_roll', 'unamused']) THEN 'fed_up'
  END;
$$;

GRANT EXECUTE ON FUNCTION public.reaction_group(text) TO anon, authenticated, service_role;

-- Used by the check constraint fragment_reactions_reaction_key_valid (010).
CREATE OR REPLACE FUNCTION public.is_reaction_key(p_key text)
RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT COALESCE(p_key = ANY (public.reaction_keys()), false);
$$;

GRANT EXECUTE ON FUNCTION public.is_reaction_key(text) TO anon, authenticated, service_role;

-- Can this reaction stay on a sensitive post? Support and Relate only.
CREATE OR REPLACE FUNCTION public.reaction_fits_sensitive(p_key text)
RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT COALESCE(public.reaction_group(p_key) IN ('support', 'relate'), false);
$$;

GRANT EXECUTE ON FUNCTION public.reaction_fits_sensitive(text) TO anon, authenticated, service_role;

-- The constraint again, so it's there (and checked) whatever ran before.
ALTER TABLE public.fragment_reactions DROP CONSTRAINT IF EXISTS fragment_reactions_reaction_key_valid;
ALTER TABLE public.fragment_reactions
  ADD CONSTRAINT fragment_reactions_reaction_key_valid
  CHECK (public.is_reaction_key(reaction_key));

-- ----------------------------------------------------------------------------
-- 2. Sensitive posts
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS is_sensitive boolean DEFAULT false NOT NULL;

-- A quote post whose original was marked sensitive: its card stays hidden.
ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS quote_hidden boolean DEFAULT false NOT NULL;

-- Runs as the writer, so row-level security on fragments decides whether
-- they can see the post (visibility, blocks, NSFW opt-in). The service role
-- sees everything.
CREATE OR REPLACE FUNCTION public.check_fragment_reaction()
RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_post record;
BEGIN
  SELECT f.is_sensitive, f.reactions_open, f.is_draft
    INTO v_post
    FROM fragments f
   WHERE f.id = NEW.fragment_id;
  IF NOT FOUND OR v_post.is_draft THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.is_reaction_key(NEW.reaction_key)
     OR (v_post.is_sensitive AND NOT public.reaction_fits_sensitive(NEW.reaction_key)) THEN
    RAISE EXCEPTION 'That reaction isn''t available on this post' USING ERRCODE = '22023';
  END IF;
  IF v_post.reactions_open IS FALSE THEN
    RAISE EXCEPTION 'Reactions are turned off on this post' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_fragment_reaction ON public.fragment_reactions;
CREATE TRIGGER trg_check_fragment_reaction
  BEFORE INSERT OR UPDATE OF reaction_key, fragment_id ON public.fragment_reactions
  FOR EACH ROW EXECUTE FUNCTION public.check_fragment_reaction();

-- A published post marked sensitive: reactions outside Support and Relate
-- go (with their notifications), reposts go (with theirs), and quotes of it
-- are hidden. Nothing comes back if it's turned off again.
CREATE OR REPLACE FUNCTION public.fragment_became_sensitive()
RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  DELETE FROM notifications
   WHERE fragment_id = NEW.id
     AND type = 'reaction'
     AND NOT public.reaction_fits_sensitive(reaction_key);
  DELETE FROM fragment_reactions
   WHERE fragment_id = NEW.id
     AND NOT public.reaction_fits_sensitive(reaction_key);
  DELETE FROM notifications
   WHERE fragment_id = NEW.id AND type = 'repost';
  DELETE FROM reposts
   WHERE original_fragment_id = NEW.id;
  UPDATE fragments
     SET quote_hidden = true
   WHERE quote_of = NEW.id AND NOT quote_hidden;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fragment_became_sensitive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_became_sensitive ON public.fragments;
CREATE TRIGGER trg_fragment_became_sensitive
  AFTER UPDATE OF is_sensitive ON public.fragments
  FOR EACH ROW
  WHEN (NEW.is_sensitive AND NOT OLD.is_sensitive)
  EXECUTE FUNCTION public.fragment_became_sensitive();

-- Reposts and quotes: as in 022, and never of a sensitive post.
CREATE OR REPLACE FUNCTION public.fragment_is_repostable(p_fragment_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM fragments f
     WHERE f.id = p_fragment_id
       AND f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.published_at IS NOT NULL
       AND f.published_at <= now()
       AND f.visibility = 'public'
       AND f.user_id <> public.anonymous_user_id()
       AND f.allow_reposts
       AND NOT f.is_sensitive
  );
$$;

REVOKE ALL ON FUNCTION public.fragment_is_repostable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_is_repostable(uuid) TO authenticated, service_role;

-- Hot: as in 022, without sensitive posts (feed_hot_visible() also drops a
-- post marked sensitive after the cached ranking was made).
CREATE OR REPLACE FUNCTION public.hot_candidates(
    p_as_of timestamp with time zone DEFAULT NULL,
    p_limit integer DEFAULT 300
) RETURNS TABLE (id uuid, score numeric)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH params AS (
    SELECT LEAST(COALESCE(p_as_of, now()), now()) AS as_of
  ), recent AS (
    SELECT f.id, f.user_id, f.published_at
      FROM fragments f, params
     WHERE f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.visibility = 'public'
       AND f.published_at <= params.as_of
       AND f.published_at > params.as_of - interval '48 hours'
       AND NOT f.is_sensitive
  ), engagement AS (
    SELECT recent.id, recent.published_at,
           (SELECT count(*) FROM fragment_reactions r, params
             WHERE r.fragment_id = recent.id AND r.user_id <> recent.user_id
               AND COALESCE(r.created_at, recent.published_at) > params.as_of - interval '24 hours') AS reactions,
           (SELECT count(*) FROM fragment_comments c, params
             WHERE c.fragment_id = recent.id AND c.deleted_at IS NULL AND c.user_id <> recent.user_id
               AND c.created_at > params.as_of - interval '24 hours') AS comments
      FROM recent
  ), under_review AS (
    SELECT public.fragments_under_review(ARRAY(SELECT id FROM recent)) AS id
  )
  SELECT e.id,
         round(public.hot_score(e.reactions, e.comments, e.published_at, params.as_of)::numeric, 9) AS score
    FROM engagement e, params
   WHERE e.reactions + e.comments > 0
     AND e.id NOT IN (SELECT ur.id FROM under_review ur WHERE ur.id IS NOT NULL)
   ORDER BY score DESC, e.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 300), 1), 1000);
$$;

REVOKE ALL ON FUNCTION public.hot_candidates(timestamp with time zone, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hot_candidates(timestamp with time zone, integer) TO service_role;

-- Which of these posts this reader may see in Hot: row-level security
-- (visibility, NSFW opt-in, removed posts), blocks either way, mutes, and
-- their blocked and muted tags. Order is the caller's to keep.
CREATE OR REPLACE FUNCTION public.feed_hot_visible(p_ids uuid[]) RETURNS SETOF uuid
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH hidden_tags AS (
    SELECT public.viewer_filtered_tag_ids(true) AS tag_id
  )
  SELECT f.id
    FROM fragments f
   WHERE f.id = ANY (p_ids[1:200])
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.visibility = 'public'
     AND f.published_at <= now()
     AND NOT f.is_sensitive
     AND NOT public.viewer_blocks_either(f.user_id)
     AND NOT public.viewer_mutes(f.user_id)
     AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                      WHERE ft.fragment_id = f.id
                        AND ft.tag_id IN (SELECT tag_id FROM hidden_tags));
$$;

REVOKE ALL ON FUNCTION public.feed_hot_visible(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_hot_visible(uuid[]) TO authenticated;

-- A quote post's card: as in 022, and unavailable once hidden.
CREATE OR REPLACE FUNCTION public.fragment_post_extras(p_fragment_ids uuid[])
RETURNS TABLE (
    fragment_id uuid,
    visibility text,
    edited_at timestamp with time zone,
    allow_reposts boolean,
    viewer_reposted boolean,
    repost_count integer,
    quote_of uuid,
    quote_available boolean,
    quote_author_id uuid,
    quote_username text,
    quote_display_name text,
    quote_avatar_url text,
    quote_title text,
    quote_excerpt text,
    quote_published_at timestamp with time zone,
    quote_content_warning text,
    quote_is_nsfw boolean
)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT f.id,
         f.visibility,
         f.edited_at,
         f.allow_reposts,
         EXISTS (SELECT 1 FROM reposts r WHERE r.original_fragment_id = f.id AND r.user_id = auth.uid()),
         (SELECT count(*)::integer FROM reposts r WHERE r.original_fragment_id = f.id),
         f.quote_of,
         q.id IS NOT NULL,
         q.user_id,
         qp.username,
         qp.display_name,
         qp.avatar_url,
         NULLIF(q.title, ''),
         left(btrim(regexp_replace(regexp_replace(q.content, '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g')), 400),
         q.published_at,
         q.content_warning,
         COALESCE(q.is_nsfw, false)
    FROM fragments f
    LEFT JOIN fragments q
           ON q.id = f.quote_of
          AND NOT f.quote_hidden
          AND q.is_draft = false
          AND q.deleted_at IS NULL
          AND q.published_at <= now()
          AND q.user_id <> public.anonymous_user_id()
          AND NOT public.viewer_blocks_either(q.user_id)
    LEFT JOIN profiles qp ON qp.id = q.user_id
   WHERE f.id = ANY (p_fragment_ids[1:200]);
$$;

REVOKE ALL ON FUNCTION public.fragment_post_extras(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_post_extras(uuid[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Set / switch / remove, and summaries
-- ----------------------------------------------------------------------------

-- The caller's reaction on a post becomes p_reaction (null: none). Returns
-- the caller's reaction afterwards. Setting the one you already have changes
-- nothing (the apps' "tap again to remove" sends null). Runs as the caller.
CREATE OR REPLACE FUNCTION public.set_fragment_reaction(p_fragment_id uuid, p_reaction text)
RETURNS text
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post record;
  v_current text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT f.is_sensitive, f.is_draft INTO v_post
    FROM fragments f WHERE f.id = p_fragment_id;
  IF NOT FOUND OR v_post.is_draft THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_reaction IS NULL THEN
    DELETE FROM fragment_reactions
     WHERE fragment_id = p_fragment_id AND user_id = v_uid;
    RETURN NULL;
  END IF;

  IF NOT public.is_reaction_key(p_reaction)
     OR (v_post.is_sensitive AND NOT public.reaction_fits_sensitive(p_reaction)) THEN
    RAISE EXCEPTION 'That reaction isn''t available on this post' USING ERRCODE = '22023';
  END IF;

  SELECT reaction_key INTO v_current
    FROM fragment_reactions
   WHERE fragment_id = p_fragment_id AND user_id = v_uid;
  IF v_current = p_reaction THEN
    RETURN p_reaction;
  END IF;

  -- The trigger checks reactions_open (and the key again).
  INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key)
  VALUES (p_fragment_id, v_uid, p_reaction)
  ON CONFLICT (fragment_id, user_id)
  DO UPDATE SET reaction_key = EXCLUDED.reaction_key, created_at = now();

  RETURN p_reaction;
END;
$$;

REVOKE ALL ON FUNCTION public.set_fragment_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_fragment_reaction(uuid, text) TO authenticated;

-- Per post you can see (up to 200): whether it's sensitive, how many
-- reactions it has, its top four ([{"key", "count"}], most used first, ties
-- in picker order), your reaction and how many left that one.
DROP FUNCTION IF EXISTS public.fragment_reaction_summaries(uuid[]);
CREATE FUNCTION public.fragment_reaction_summaries(p_fragment_ids uuid[])
RETURNS TABLE (fragment_id uuid, is_sensitive boolean, total integer, top jsonb, viewer_reaction text,
               viewer_count integer)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT f.id,
         f.is_sensitive,
         (SELECT count(*)::integer FROM fragment_reactions r WHERE r.fragment_id = f.id),
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('key', c.reaction_key, 'count', c.n) ORDER BY c.n DESC, c.pos)
             FROM (SELECT r.reaction_key,
                          count(*)::integer AS n,
                          array_position(public.reaction_keys(), r.reaction_key) AS pos
                     FROM fragment_reactions r
                    WHERE r.fragment_id = f.id
                    GROUP BY r.reaction_key
                    ORDER BY n DESC, pos
                    LIMIT 4) c
         ), '[]'::jsonb),
         (SELECT r.reaction_key
            FROM fragment_reactions r
           WHERE r.fragment_id = f.id
             AND r.user_id = auth.uid()),
         (SELECT count(*)::integer
            FROM fragment_reactions r
           WHERE r.fragment_id = f.id
             AND r.reaction_key = (SELECT mine.reaction_key
                                     FROM fragment_reactions mine
                                    WHERE mine.fragment_id = f.id
                                      AND mine.user_id = auth.uid()))
    FROM fragments f
   WHERE f.id = ANY ((p_fragment_ids)[1:200]);
$$;

REVOKE ALL ON FUNCTION public.fragment_reaction_summaries(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fragment_reaction_summaries(uuid[]) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Who reacted: any reaction key is a tab
-- ----------------------------------------------------------------------------

-- As in 022, without sets: the tab is 'comments', 'reposts', 'reactions'
-- (everyone who reacted) or a key. reaction_key is the person's reaction
-- on the reaction tabs, null on Comments and Reposts.
DROP FUNCTION IF EXISTS public.fragment_people(uuid, text, timestamp with time zone, uuid, integer);
DROP FUNCTION IF EXISTS public.fragment_people_all(uuid, text);
CREATE FUNCTION public.fragment_people_all(p_fragment_id uuid, p_tab text)
RETURNS TABLE (user_id uuid, at timestamp with time zone, reaction_key text)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH post AS (
    SELECT f.id
      FROM fragments f
     WHERE f.id = p_fragment_id AND f.is_draft = false
  ), people AS (
    SELECT c.user_id, max(c.created_at) AS at, NULL::text AS reaction_key
      FROM fragment_comments c, post
     WHERE p_tab = 'comments'
       AND c.fragment_id = post.id
       AND c.deleted_at IS NULL
     GROUP BY c.user_id
    UNION ALL
    SELECT r.user_id, r.created_at, NULL::text
      FROM reposts r, post
     WHERE p_tab = 'reposts'
       AND r.original_fragment_id = post.id
    UNION ALL
    SELECT r.user_id, r.created_at, r.reaction_key
      FROM fragment_reactions r, post
     WHERE (p_tab = 'reactions' OR public.is_reaction_key(p_tab))
       AND r.fragment_id = post.id
       AND (p_tab = 'reactions' OR r.reaction_key = p_tab)
  )
  SELECT people.user_id, COALESCE(people.at, '-infinity'), people.reaction_key
    FROM people
   WHERE people.user_id <> public.anonymous_user_id()
     AND NOT EXISTS (SELECT 1 FROM blocked_users b
                      WHERE b.blocker_id = auth.uid() AND b.blocked_id = people.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users m
                      WHERE m.muter_id = auth.uid() AND m.muted_id = people.user_id);
$$;

REVOKE ALL ON FUNCTION public.fragment_people_all(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people_all(uuid, text) TO authenticated;

-- People per tab: {"comments": n, "reposts": n, "reactions": n, "<key>": n,
-- ...}, with a key for each reaction someone (counted) left. Null when the caller can't
-- see the post.
CREATE OR REPLACE FUNCTION public.fragment_people_counts(p_fragment_id uuid)
RETURNS jsonb
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT jsonb_build_object(
           'comments', (SELECT count(*) FROM public.fragment_people_all(f.id, 'comments')),
           'reposts', (SELECT count(*) FROM public.fragment_people_all(f.id, 'reposts')),
           'reactions', (SELECT count(*) FROM public.fragment_people_all(f.id, 'reactions'))
         )
         || COALESCE((
           SELECT jsonb_object_agg(k.key, k.n)
             FROM (SELECT used.reaction_key AS key,
                          (SELECT count(*) FROM public.fragment_people_all(f.id, used.reaction_key)) AS n
                     FROM (SELECT DISTINCT r.reaction_key
                             FROM fragment_reactions r
                            WHERE r.fragment_id = f.id) used) k
            WHERE k.n > 0
         ), '{}'::jsonb)
    FROM fragments f
   WHERE f.id = p_fragment_id AND f.is_draft = false;
$$;

REVOKE ALL ON FUNCTION public.fragment_people_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people_counts(uuid) TO authenticated;

-- As in 019, with each person's reaction key. A page of people behind a tab,
-- newest first. Pass the last row's (at, user_id) as p_before_at /
-- p_before_user for the next page.
CREATE FUNCTION public.fragment_people(
    p_fragment_id uuid,
    p_tab text,
    p_before_at timestamp with time zone DEFAULT NULL,
    p_before_user uuid DEFAULT NULL,
    p_limit integer DEFAULT 30
) RETURNS TABLE (
    user_id uuid,
    username text,
    display_name text,
    avatar_url text,
    at timestamp with time zone,
    reaction_key text
)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url, a.at, a.reaction_key
    FROM public.fragment_people_all(p_fragment_id, p_tab) a
    JOIN profiles p ON p.id = a.user_id
   WHERE p_before_at IS NULL
      OR (a.at, a.user_id) < (p_before_at,
                              COALESCE(p_before_user, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
   ORDER BY a.at DESC, a.user_id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 51);
$$;

REVOKE ALL ON FUNCTION public.fragment_people(uuid, text, timestamp with time zone, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people(uuid, text, timestamp with time zone, uuid, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Notifications and Discover, without sets
-- ----------------------------------------------------------------------------

-- As in 011; a 'reaction' notification names the caller's reaction on the
-- post (any key).
CREATE OR REPLACE FUNCTION public.create_notification(
    p_user_id uuid,
    p_type text,
    p_fragment_id uuid DEFAULT NULL,
    p_comment_id uuid DEFAULT NULL,
    p_conversation_id uuid DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_anon constant uuid := public.anonymous_user_id();
  v_to_anon_author boolean := false;
  v_anon_comment boolean := false;
  v_ok boolean := false;
  v_reaction text;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  -- The caller wrote this comment as "Anonymous".
  IF p_comment_id IS NOT NULL THEN
    v_anon_comment := EXISTS (
      SELECT 1 FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
      WHERE ca.comment_id = p_comment_id AND ca.user_id = v_actor AND c.user_id = v_anon
    );
  END IF;

  IF p_user_id = v_anon THEN
    IF p_type = 'comment_reaction' THEN
      IF p_comment_id IS NULL THEN
        RETURN NULL;
      END IF;
      SELECT ca.user_id INTO p_user_id
        FROM comment_authors ca
        JOIN fragment_comments c ON c.id = ca.comment_id
       WHERE ca.comment_id = p_comment_id AND c.user_id = v_anon;
    ELSIF p_type = 'reply' THEN
      IF p_comment_id IS NULL THEN
        RETURN NULL;
      END IF;
      SELECT ca.user_id INTO p_user_id
        FROM fragment_comments c
        JOIN fragment_comments parent ON parent.id = c.parent_id
        JOIN comment_authors ca ON ca.comment_id = parent.id
       WHERE c.id = p_comment_id AND parent.user_id = v_anon;
    ELSIF p_fragment_id IS NOT NULL AND p_type IN ('like', 'reaction', 'repost', 'comment') THEN
      SELECT fa.user_id INTO p_user_id
        FROM fragment_authors fa
        JOIN fragments f ON f.id = fa.fragment_id
       WHERE fa.fragment_id = p_fragment_id AND f.user_id = v_anon;
    ELSE
      RETURN NULL;
    END IF;
    IF p_user_id IS NULL THEN
      RETURN NULL;
    END IF;
    v_to_anon_author := true;
  END IF;

  IF p_user_id IS NULL OR p_user_id = v_actor THEN
    RETURN NULL;
  END IF;

  CASE p_type
    WHEN 'follow' THEN
      v_ok := EXISTS (
        SELECT 1 FROM follows
        WHERE follower_id = v_actor AND following_id = p_user_id
      );
    WHEN 'like' THEN
      -- Old clients: any reaction of theirs on the post.
      v_ok := EXISTS (
        SELECT 1 FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
        WHERE r.fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'reaction' THEN
      -- Their reaction on the post; the notification names it.
      SELECT r.reaction_key INTO v_reaction
        FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
       WHERE r.fragment_id = p_fragment_id
         AND r.user_id = v_actor
         AND (f.user_id = p_user_id OR v_to_anon_author);
      v_ok := v_reaction IS NOT NULL;
    WHEN 'repost' THEN
      v_ok := EXISTS (
        SELECT 1 FROM reposts r
        JOIN fragments f ON f.id = r.original_fragment_id
        WHERE r.original_fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'comment' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragments f ON f.id = c.fragment_id
        LEFT JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND (c.user_id = v_actor OR v_anon_comment)
          AND c.fragment_id = p_fragment_id
          AND (f.user_id = p_user_id OR parent.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'reply' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND (c.user_id = v_actor OR v_anon_comment)
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
          AND (parent.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'comment_reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM comment_reactions r
        JOIN fragment_comments c ON c.id = r.comment_id
        WHERE r.comment_id = p_comment_id
          AND r.user_id = v_actor
          AND (c.user_id = p_user_id OR v_to_anon_author)
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
      );
    WHEN 'mention' THEN
      v_ok := EXISTS (SELECT 1 FROM fragments WHERE id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_authors
                       WHERE fragment_id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_comments WHERE id = p_comment_id AND user_id = v_actor)
           OR v_anon_comment;
      -- Mentioned from an anonymous post: it comes from "Anonymous".
      IF p_comment_id IS NULL AND EXISTS (
        SELECT 1 FROM fragment_authors WHERE fragment_id = p_fragment_id AND user_id = v_actor
      ) THEN
        v_actor := v_anon;
      END IF;
    WHEN 'message' THEN
      v_ok := public.is_active_conversation_participant(p_conversation_id)
          AND EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = p_conversation_id
              AND user_id = p_user_id
              AND status = 'accepted'
          );
    WHEN 'community_join_approved', 'community_join_rejected' THEN
      v_ok := EXISTS (
        SELECT 1 FROM community_join_requests jr
        JOIN community_members m ON m.community_id = jr.community_id
        WHERE jr.user_id = p_user_id
          AND m.user_id = v_actor
          AND m.role IN ('admin', 'moderator')
      );
    WHEN 'age_warning', 'appeal_approved', 'appeal_rejected', 'moderation_action' THEN
      v_ok := public.is_site_staff();
    ELSE
      v_ok := false;
  END CASE;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'Not allowed to create a % notification for this user', p_type
      USING ERRCODE = '42501';
  END IF;

  -- From an anonymous comment: it comes from "Anonymous".
  IF v_anon_comment AND p_type IN ('comment', 'reply', 'mention') THEN
    v_actor := v_anon;
  END IF;

  -- One reaction notification per person and post: switching replaces it.
  IF p_type = 'reaction' THEN
    DELETE FROM notifications
     WHERE user_id = p_user_id AND actor_id = v_actor
       AND type = 'reaction' AND fragment_id = p_fragment_id;
  END IF;

  INSERT INTO notifications
    (user_id, actor_id, type, fragment_id, comment_id, conversation_id, reaction_key)
  VALUES
    (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id, v_reaction)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;

-- As in 010; every reaction counts.
CREATE OR REPLACE FUNCTION public.feed_discover(
    p_as_of timestamp with time zone DEFAULT NULL,
    p_after_score numeric DEFAULT NULL,
    p_after_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 20
) RETURNS TABLE (id uuid, published_at timestamp with time zone, score numeric)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH params AS (
    SELECT LEAST(COALESCE(p_as_of, now()), now()) AS as_of
  ), hidden_tags AS (
    SELECT public.viewer_filtered_tag_ids(true) AS tag_id
  ), ranked AS (
    SELECT f.id, f.published_at,
           round(public.discover_score(
             (SELECT count(*) FROM fragment_reactions r WHERE r.fragment_id = f.id),
             (SELECT count(*) FROM fragment_comments c
               WHERE c.fragment_id = f.id AND c.deleted_at IS NULL),
             f.published_at, params.as_of)::numeric, 9) AS score
      FROM fragments f, params
     WHERE f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.visibility = 'public'
       AND f.published_at <= params.as_of
       AND f.published_at > params.as_of - interval '7 days'
       AND NOT EXISTS (SELECT 1 FROM blocked_users b
                        WHERE b.blocker_id = auth.uid() AND b.blocked_id = f.user_id)
       AND NOT EXISTS (SELECT 1 FROM muted_users mu
                        WHERE mu.muter_id = auth.uid() AND mu.muted_id = f.user_id)
       AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                        WHERE ft.fragment_id = f.id
                          AND ft.tag_id IN (SELECT tag_id FROM hidden_tags))
  )
  SELECT ranked.id, ranked.published_at, ranked.score
    FROM ranked
   WHERE p_after_score IS NULL
      OR (ranked.score, ranked.id) < (p_after_score,
                                      COALESCE(p_after_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
   ORDER BY ranked.score DESC, ranked.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51);
$$;

REVOKE ALL ON FUNCTION public.feed_discover(timestamp with time zone, numeric, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_discover(timestamp with time zone, numeric, uuid, integer) TO authenticated;

-- Nothing uses the sets any more.
DROP FUNCTION IF EXISTS public.reaction_set_for(text, boolean);

COMMIT;
