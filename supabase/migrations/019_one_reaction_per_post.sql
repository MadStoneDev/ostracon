-- ============================================================================
-- 019_one_reaction_per_post
--
-- Phase F, prompt 18 (F.18): one reaction per person per post, and who
-- reacted or commented.
--
--   1. One reaction per user and post (was one per user, post and set, so a
--      post flagged NSFW could hold an old-set reaction next to a new one).
--      Existing duplicates keep each person's most recent reaction (latest
--      created_at, then id); the unique index on (fragment_id, user_id)
--      replaces fragment_reactions_one_per_set.
--   2. set_fragment_reaction(post, key or null): picking another reaction
--      replaces yours (whatever set it was in); null removes it. Same
--      signature and errors as 010.
--   3. fragment_people(post, tab, before_at, before_user, limit): who
--      commented (tab 'comments': each person once, by their latest comment)
--      or reacted with one reaction of the post's current set (tab = the
--      key), newest first, keyset-paged on (at, user_id). Leaves out the
--      anonymous placeholder and accounts the caller blocked or muted.
--      fragment_people_counts(post): the same people counted per tab.
--      Both run as the caller, so the post must be one they can see.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. One per user and post
-- ----------------------------------------------------------------------------

DELETE FROM public.fragment_reactions r
 USING public.fragment_reactions newer
 WHERE newer.fragment_id = r.fragment_id
   AND newer.user_id = r.user_id
   AND newer.id <> r.id
   AND (COALESCE(newer.created_at, '-infinity'), newer.id)
     > (COALESCE(r.created_at, '-infinity'), r.id);

CREATE UNIQUE INDEX IF NOT EXISTS fragment_reactions_one_per_post
  ON public.fragment_reactions USING btree (fragment_id, user_id);

DROP INDEX IF EXISTS public.fragment_reactions_one_per_set;

-- Who reacted with what, newest first (the people sheet).
CREATE INDEX IF NOT EXISTS idx_fragment_reactions_fragment_key_recent
  ON public.fragment_reactions USING btree (fragment_id, reaction_key, created_at DESC, user_id);

-- ----------------------------------------------------------------------------
-- 2. Set / switch / remove
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_fragment_reaction(p_fragment_id uuid, p_reaction text)
RETURNS text
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post record;
  v_set text;
  v_current text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT f.post_type, f.is_nsfw, f.is_draft INTO v_post
    FROM fragments f WHERE f.id = p_fragment_id;
  IF NOT FOUND OR v_post.is_draft THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  v_set := public.reaction_set_for(v_post.post_type, v_post.is_nsfw);

  IF p_reaction IS NULL THEN
    DELETE FROM fragment_reactions
     WHERE fragment_id = p_fragment_id AND user_id = v_uid;
    RETURN NULL;
  END IF;

  IF NOT public.is_reaction_key(p_reaction) OR split_part(p_reaction, '.', 1) <> v_set THEN
    RAISE EXCEPTION 'That reaction isn''t available on this post' USING ERRCODE = '22023';
  END IF;

  SELECT reaction_key INTO v_current
    FROM fragment_reactions
   WHERE fragment_id = p_fragment_id AND user_id = v_uid;
  IF v_current = p_reaction THEN
    RETURN p_reaction;
  END IF;

  -- The trigger checks reactions_open (and the set again).
  INSERT INTO fragment_reactions (fragment_id, user_id, reaction_key)
  VALUES (p_fragment_id, v_uid, p_reaction)
  ON CONFLICT (fragment_id, user_id)
  DO UPDATE SET reaction_key = EXCLUDED.reaction_key, created_at = now();

  RETURN p_reaction;
END;
$$;

REVOKE ALL ON FUNCTION public.set_fragment_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_fragment_reaction(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Who commented or reacted
-- ----------------------------------------------------------------------------

-- Everyone behind a tab, before paging: one row per person with the time
-- that orders them. Empty when the caller can't see the post (row-level
-- security on fragments) or the tab isn't the post's.
CREATE OR REPLACE FUNCTION public.fragment_people_all(p_fragment_id uuid, p_tab text)
RETURNS TABLE (user_id uuid, at timestamp with time zone)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH post AS (
    SELECT f.id, public.reaction_set_for(f.post_type, f.is_nsfw) AS reaction_set
      FROM fragments f
     WHERE f.id = p_fragment_id AND f.is_draft = false
  ), people AS (
    SELECT c.user_id, max(c.created_at) AS at
      FROM fragment_comments c, post
     WHERE p_tab = 'comments'
       AND c.fragment_id = post.id
       AND c.deleted_at IS NULL
     GROUP BY c.user_id
    UNION ALL
    SELECT r.user_id, r.created_at
      FROM fragment_reactions r, post
     WHERE p_tab <> 'comments'
       AND split_part(p_tab, '.', 1) = post.reaction_set
       AND r.fragment_id = post.id
       AND r.reaction_key = p_tab
  )
  SELECT people.user_id, COALESCE(people.at, '-infinity')
    FROM people
   WHERE people.user_id <> public.anonymous_user_id()
     AND NOT EXISTS (SELECT 1 FROM blocked_users b
                      WHERE b.blocker_id = auth.uid() AND b.blocked_id = people.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users m
                      WHERE m.muter_id = auth.uid() AND m.muted_id = people.user_id);
$$;

REVOKE ALL ON FUNCTION public.fragment_people_all(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people_all(uuid, text) TO authenticated;

-- A page of people behind a tab, newest first. Pass the last row's (at,
-- user_id) as p_before_at / p_before_user for the next page.
CREATE OR REPLACE FUNCTION public.fragment_people(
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
    at timestamp with time zone
)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT p.id, p.username, p.display_name, p.avatar_url, a.at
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

-- People per tab: {"comments": n, "<key>": n, ...} for the post's current
-- set (every key present). Null when the caller can't see the post.
CREATE OR REPLACE FUNCTION public.fragment_people_counts(p_fragment_id uuid)
RETURNS jsonb
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT jsonb_object_agg(t.tab, (SELECT count(*) FROM public.fragment_people_all(f.id, t.tab)))
    FROM fragments f
   CROSS JOIN LATERAL (
     SELECT 'comments' AS tab
     UNION ALL
     SELECT k FROM unnest(ARRAY[
       'vent.heard', 'vent.hug', 'vent.same', 'vent.strength',
       'story.loved_it', 'story.gripping', 'story.beautiful', 'story.more_please',
       'after_dark.hot', 'after_dark.into_it', 'after_dark.wow', 'after_dark.encore'
     ]) AS k
      WHERE split_part(k, '.', 1) = public.reaction_set_for(f.post_type, f.is_nsfw)
   ) t
   WHERE f.id = p_fragment_id AND f.is_draft = false
   GROUP BY f.id;
$$;

REVOKE ALL ON FUNCTION public.fragment_people_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people_counts(uuid) TO authenticated;

COMMIT;
