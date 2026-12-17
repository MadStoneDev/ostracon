-- ============================================================================
-- 031_server_writes_revisions
--
-- Phase F, prompt 35 (F.35), security and privacy fixes from
-- docs/audits/f30-f33-review.md. Runs after 030 and BEFORE the F.35 site is
-- deployed; it only adds and tightens, so the site that's live keeps
-- working. 032 takes the old direct access away: run that after the deploy.
--
--   1. Making a post anonymous rewrites every notification that names its
--      writer for that post (mentions, quotes, reposts and reactions, not
--      only comments), in the same transaction, and drops pushes still
--      waiting that name them. A notification written a moment late is
--      caught too (trg_notification_anonymity). Existing ones are fixed.
--   2. fragments.revision: goes up by one each time the writer's words or
--      choices change. The server saves with "where revision = the one I
--      read", so a stale save matches nothing (409 post_changed).
--   3. viewer_can_see_fragment(): the fragments read policy as a function.
--      Every function that reads reactions now checks it and runs as
--      SECURITY DEFINER, so the table itself can be closed (032).
--   4. Scoped reads for other activity: follow_counts(), follow_people(),
--      profile_community_roles(), comment_like_summaries(),
--      community_reaction_count().
--   5. <name>_as(p_actor, ...): each function that writes, for the server
--      (service role) to call for the person it has checked.
--   6. notifications.type may be 'scheduled_unpublished_community': a
--      scheduled post went back to drafts because its writer can't post in
--      its community any more.
--   7. A reaction, repost or quote written while its post is being marked
--      sensitive is refused or cleared, whichever comes first.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Anonymous after publishing
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_notifications_fragment ON public.notifications (fragment_id);

-- As in 008, plus the post-level notifications and waiting pushes. Names
-- come back only when the writer turns Anonymous off, not when an anonymous
-- post goes back to drafts (its user_id returns to the writer then).
CREATE OR REPLACE FUNCTION public.sync_comment_anonymity() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anon constant uuid := public.anonymous_user_id();
BEGIN
  IF NEW.user_id = v_anon AND OLD.user_id IS DISTINCT FROM v_anon THEN
    -- Now anonymous: take over the author's comments on it.
    INSERT INTO comment_authors (comment_id, user_id)
    SELECT c.id, c.user_id
      FROM fragment_comments c
     WHERE c.fragment_id = NEW.id AND c.user_id = OLD.user_id
    ON CONFLICT (comment_id) DO UPDATE SET user_id = EXCLUDED.user_id;
    UPDATE fragment_comments
       SET user_id = v_anon
     WHERE fragment_id = NEW.id AND user_id = OLD.user_id;
    -- Everything about this post that came from the writer.
    UPDATE notifications
       SET actor_id = v_anon
     WHERE fragment_id = NEW.id AND actor_id = OLD.user_id;
    UPDATE notifications n
       SET actor_id = v_anon
      FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
     WHERE c.fragment_id = NEW.id
       AND n.comment_id = ca.comment_id
       AND n.actor_id = ca.user_id;
    -- Pushes not sent yet say the name in their text: their own replies,
    -- and "X added to the thread".
    DELETE FROM push_outbox p
     WHERE p.sent_at IS NULL
       AND (p.dedupe_key = 'chapter:' || NEW.id
            OR p.dedupe_key IN (SELECT 'reply:' || ca.comment_id
                                  FROM comment_authors ca
                                  JOIN fragment_comments c ON c.id = ca.comment_id
                                 WHERE c.fragment_id = NEW.id));
  ELSIF NEW.user_id IS DISTINCT FROM v_anon AND NOT NEW.is_anonymous
        AND (OLD.user_id = v_anon OR OLD.is_anonymous) THEN
    -- No longer anonymous: give the comments back.
    UPDATE notifications n
       SET actor_id = ca.user_id
      FROM comment_authors ca
      JOIN fragment_comments c ON c.id = ca.comment_id
     WHERE c.fragment_id = NEW.id
       AND n.comment_id = ca.comment_id
       AND n.actor_id = v_anon;
    -- Only the writer can be "Anonymous" on the post itself.
    UPDATE notifications
       SET actor_id = NEW.user_id
     WHERE fragment_id = NEW.id AND comment_id IS NULL AND actor_id = v_anon;
    UPDATE fragment_comments c
       SET user_id = ca.user_id
      FROM comment_authors ca
     WHERE ca.comment_id = c.id
       AND c.fragment_id = NEW.id
       AND c.user_id = v_anon;
    DELETE FROM comment_authors ca
     USING fragment_comments c
     WHERE c.id = ca.comment_id AND c.fragment_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_comment_anonymity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_comment_anonymity ON public.fragments;
CREATE TRIGGER trg_fragment_comment_anonymity
  AFTER UPDATE ON public.fragments
  FOR EACH ROW
  WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.is_anonymous IS DISTINCT FROM NEW.is_anonymous)
  EXECUTE FUNCTION public.sync_comment_anonymity();

-- A notification from a post's writer about that post, written after (or
-- while) the post became anonymous: it comes from "Anonymous". The row lock
-- waits for an edit that hasn't committed yet; an edit that comes second
-- waits for this insert and then rewrites it (above).
CREATE OR REPLACE FUNCTION public.anonymise_notification() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anonymous boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM fragments f WHERE f.id = NEW.fragment_id AND f.user_id = NEW.actor_id)
     AND NOT EXISTS (SELECT 1 FROM fragment_authors fa WHERE fa.fragment_id = NEW.fragment_id AND fa.user_id = NEW.actor_id) THEN
    RETURN NEW;
  END IF;
  SELECT f.is_anonymous INTO v_anonymous FROM fragments f WHERE f.id = NEW.fragment_id FOR SHARE;
  IF v_anonymous THEN
    NEW.actor_id := public.anonymous_user_id();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.anonymise_notification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notification_anonymity ON public.notifications;
CREATE TRIGGER trg_notification_anonymity
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.fragment_id IS NOT NULL AND NEW.actor_id IS NOT NULL)
  EXECUTE FUNCTION public.anonymise_notification();

-- Posts that became anonymous before this: their notifications still named
-- the writer.
UPDATE public.notifications n
   SET actor_id = public.anonymous_user_id()
  FROM public.fragment_authors fa
 WHERE fa.fragment_id = n.fragment_id
   AND fa.user_id = n.actor_id;

-- ----------------------------------------------------------------------------
-- 2. Revisions
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments ADD COLUMN IF NOT EXISTS revision integer DEFAULT 1 NOT NULL;

COMMENT ON COLUMN public.fragments.revision IS
  'Goes up by one each time the writer''s words or choices change. An edit names the revision it started from; the server refuses a stale one (409 post_changed).';

-- A chapter's NSFW flag, warning and community are its story's: changing
-- the story doesn't make an open chapter editor stale.
CREATE OR REPLACE FUNCTION public.bump_fragment_revision() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NEW.revision IS DISTINCT FROM OLD.revision
     OR (NEW.title, NEW.content, NEW.comments_open, NEW.reactions_open, NEW.is_draft, NEW.published_at,
         NEW.visibility, NEW.is_anonymous, NEW.allow_reposts, NEW.is_sensitive, NEW.quote_of,
         NEW.series_slug, NEW.series_title, NEW.series_position, NEW.story_id, NEW.deleted_at)
        IS DISTINCT FROM
        (OLD.title, OLD.content, OLD.comments_open, OLD.reactions_open, OLD.is_draft, OLD.published_at,
         OLD.visibility, OLD.is_anonymous, OLD.allow_reposts, OLD.is_sensitive, OLD.quote_of,
         OLD.series_slug, OLD.series_title, OLD.series_position, OLD.story_id, OLD.deleted_at)
     OR (NEW.story_id IS NULL
         AND (NEW.is_nsfw, NEW.content_warning, NEW.community_id)
             IS DISTINCT FROM (OLD.is_nsfw, OLD.content_warning, OLD.community_id)) THEN
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_fragment_revision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_revision ON public.fragments;
CREATE TRIGGER trg_fragment_revision
  BEFORE UPDATE ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.bump_fragment_revision();

-- ----------------------------------------------------------------------------
-- 3. Reactions: read through functions that check the post
-- ----------------------------------------------------------------------------

-- The policy "Read fragments the viewer is allowed to see" (fragments) as a
-- function, for SECURITY DEFINER functions, which skip it. Change both
-- together: supabase/tests/031_*.test.sql compares them.
CREATE OR REPLACE FUNCTION public.viewer_can_see_fragment(p_fragment_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM fragments f
     WHERE f.id = p_fragment_id
       AND (
         f.user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM fragment_authors fa WHERE fa.fragment_id = f.id AND fa.user_id = auth.uid())
         OR (f.is_draft = false AND public.is_site_staff())
         OR (
           f.is_draft = false
           AND f.deleted_at IS NULL
           AND (f.published_at IS NULL OR f.published_at <= now())
           AND (COALESCE(f.is_nsfw, false) = false OR public.viewer_shows_nsfw())
           AND (
             f.visibility IN ('public', 'ghost')
             OR (f.visibility IN ('followers', 'mutuals')
                 AND EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = auth.uid() AND x.following_id = f.user_id)
                 AND (f.visibility = 'followers'
                      OR EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = f.user_id AND x.following_id = auth.uid())))
           )
         )
       )
  );
$$;

REVOKE ALL ON FUNCTION public.viewer_can_see_fragment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.viewer_can_see_fragment(uuid) TO anon, authenticated, service_role;

-- As in 029, checking the post itself.
CREATE OR REPLACE FUNCTION public.fragment_reaction_summaries(p_fragment_ids uuid[])
RETURNS TABLE (fragment_id uuid, is_sensitive boolean, total integer, top jsonb, viewer_reaction text,
               viewer_count integer)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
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
   WHERE f.id = ANY ((p_fragment_ids)[1:200])
     AND public.viewer_can_see_fragment(f.id);
$$;

CREATE OR REPLACE FUNCTION public.fragment_people_all(p_fragment_id uuid, p_tab text)
RETURNS TABLE (user_id uuid, at timestamp with time zone, reaction_key text)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  WITH post AS (
    SELECT f.id
      FROM fragments f
     WHERE f.id = p_fragment_id AND f.is_draft = false
       AND public.viewer_can_see_fragment(f.id)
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

CREATE OR REPLACE FUNCTION public.fragment_people_counts(p_fragment_id uuid)
RETURNS jsonb
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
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
   WHERE f.id = p_fragment_id AND f.is_draft = false
     AND public.viewer_can_see_fragment(f.id);
$$;

-- As in 029 (Discover's ranking counts every reaction).
CREATE OR REPLACE FUNCTION public.feed_discover(
    p_as_of timestamp with time zone DEFAULT NULL,
    p_after_score numeric DEFAULT NULL,
    p_after_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 20
) RETURNS TABLE (id uuid, published_at timestamp with time zone, score numeric)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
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
       -- What row-level security leaves of live public posts.
       AND (COALESCE(f.is_nsfw, false) = false
            OR (SELECT public.viewer_shows_nsfw())
            OR f.user_id = auth.uid()
            OR f.id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
            OR (SELECT public.is_site_staff()))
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

-- As in 010 / 021, checking the post itself.
CREATE OR REPLACE FUNCTION public.my_reacted_posts(p_before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(fragment_id uuid, reaction_key text, reacted_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT r.fragment_id,
         r.reaction_key,
         COALESCE(r.created_at, '-infinity'::timestamptz) AS reacted_at
    FROM fragment_reactions r
    JOIN fragments f ON f.id = r.fragment_id
   WHERE auth.uid() IS NOT NULL
     AND r.user_id = auth.uid()
     AND f.is_draft = false
     AND public.viewer_can_see_fragment(f.id)
     AND f.deleted_at IS NULL
     AND (
       p_before_at IS NULL
       OR (COALESCE(r.created_at, '-infinity'::timestamptz), r.fragment_id)
          < (p_before_at, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
     )
   ORDER BY COALESCE(r.created_at, '-infinity'::timestamptz) DESC, r.fragment_id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$function$;

CREATE OR REPLACE FUNCTION public.fragment_comment_stats(p_fragment_ids uuid[])
 RETURNS TABLE(fragment_id uuid, comment_count integer, viewer_commented boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Visibility is checked once per post (viewer_can_see_fragment),
  -- and the caller's anonymous comments are looked up once, not per row.
  WITH visible AS (
    SELECT f.id FROM fragments f WHERE f.id = ANY (p_fragment_ids[1:200])
      AND public.viewer_can_see_fragment(f.id)
  ),
  me AS (
    SELECT auth.uid() AS id
  ),
  mine AS (
    SELECT ca.comment_id FROM comment_authors ca, me WHERE ca.user_id = me.id
  )
  SELECT c.fragment_id,
         count(*)::integer AS comment_count,
         COALESCE(bool_or(c.user_id = me.id OR c.id IN (SELECT comment_id FROM mine)), false) AS viewer_commented
    FROM fragment_comments c
    JOIN visible v ON v.id = c.fragment_id
   CROSS JOIN me
   WHERE c.deleted_at IS NULL
   GROUP BY c.fragment_id;
$function$;

-- A community's analytics: reactions on its posts the caller can see.
CREATE OR REPLACE FUNCTION public.community_reaction_count(p_community_id uuid) RETURNS integer
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT count(*)::integer
    FROM fragments f
    JOIN fragment_reactions r ON r.fragment_id = f.id
   WHERE f.community_id = p_community_id
     AND (public.community_role(p_community_id) IN ('admin', 'moderator') OR public.is_community_creator(p_community_id))
     AND public.viewer_can_see_fragment(f.id);
$$;

REVOKE ALL ON FUNCTION public.community_reaction_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.community_reaction_count(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Follows, communities and comment likes: scoped reads
-- ----------------------------------------------------------------------------

-- How many people follow someone, and how many they follow (the profile's
-- numbers). Signed in only.
CREATE OR REPLACE FUNCTION public.follow_counts(p_user_id uuid)
RETURNS TABLE (followers integer, following integer)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT (SELECT count(*)::integer FROM follows WHERE following_id = p_user_id),
         (SELECT count(*)::integer FROM follows WHERE follower_id = p_user_id)
   WHERE auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.follow_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.follow_counts(uuid) TO authenticated;

-- Someone's 'followers' or 'following', newest first, and whether you
-- follow each and they follow you. Nothing across a block either way, and
-- nobody in the list who is on the other side of one.
CREATE OR REPLACE FUNCTION public.follow_people(p_user_id uuid, p_which text, p_limit integer DEFAULT 200)
RETURNS TABLE (user_id uuid, viewer_follows boolean, follows_viewer boolean)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  WITH edges AS (
    SELECT CASE WHEN p_which = 'followers' THEN f.follower_id ELSE f.following_id END AS id, f.created_at
      FROM follows f
     WHERE (p_which = 'followers' AND f.following_id = p_user_id)
        OR (p_which = 'following' AND f.follower_id = p_user_id)
  )
  SELECT e.id,
         EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = auth.uid() AND x.following_id = e.id),
         EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = e.id AND x.following_id = auth.uid())
    FROM edges e
   WHERE auth.uid() IS NOT NULL
     AND NOT public.viewer_blocks_either(p_user_id)
     AND NOT public.viewer_blocks_either(e.id)
   ORDER BY e.created_at DESC NULLS LAST, e.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
$$;

REVOKE ALL ON FUNCTION public.follow_people(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.follow_people(uuid, text, integer) TO authenticated;

-- The communities someone is in (a profile's Communities tab): NSFW ones
-- only for themselves or with the opt-in, nothing across a block.
CREATE OR REPLACE FUNCTION public.profile_community_roles(p_user_id uuid)
RETURNS TABLE (community_id uuid, role text)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT m.community_id, m.role
    FROM community_members m
    JOIN communities c ON c.id = m.community_id
   WHERE auth.uid() IS NOT NULL
     AND m.user_id = p_user_id
     AND NOT public.viewer_blocks_either(p_user_id)
     AND (COALESCE(c.is_nsfw, false) = false OR p_user_id = auth.uid() OR public.viewer_shows_nsfw())
   LIMIT 200;
$$;

REVOKE ALL ON FUNCTION public.profile_community_roles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_community_roles(uuid) TO authenticated;

-- Likes on comments you can see: how many, and whether one is yours. Never who.
CREATE OR REPLACE FUNCTION public.comment_like_summaries(p_comment_ids uuid[])
RETURNS TABLE (comment_id uuid, like_count integer, liked boolean)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT c.id, count(*)::integer, COALESCE(bool_or(r.user_id = auth.uid()), false)
    FROM fragment_comments c
    JOIN comment_reactions r ON r.comment_id = c.id
    JOIN fragment_reaction_types t ON t.id = r.type AND t.type = 'like'
   WHERE c.id = ANY (p_comment_ids[1:500])
     AND c.deleted_at IS NULL
     AND c.fragment_id IN (
       SELECT p.fragment_id
         FROM (SELECT DISTINCT x.fragment_id FROM fragment_comments x WHERE x.id = ANY (p_comment_ids[1:500])) p
        WHERE public.viewer_can_see_fragment(p.fragment_id))
   GROUP BY c.id;
$$;

REVOKE ALL ON FUNCTION public.comment_like_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comment_like_summaries(uuid[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Write functions, for the server only
-- ----------------------------------------------------------------------------

-- For the rest of this transaction auth.uid() is this person, so the
-- functions below run their usual checks for them. Only the <name>_as
-- functions (and the database owner) can call it.
CREATE OR REPLACE FUNCTION public.act_as(p_actor uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', p_actor::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
END;
$$;

REVOKE ALL ON FUNCTION public.act_as(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- set_fragment_reaction() used to rely on row-level security to hide posts.
CREATE OR REPLACE FUNCTION public.set_fragment_reaction_as(p_actor uuid, p_fragment_id uuid, p_reaction text) RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  IF NOT public.viewer_can_see_fragment(p_fragment_id) THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN public.set_fragment_reaction(p_fragment_id, p_reaction);
END;
$$;
REVOKE ALL ON FUNCTION public.set_fragment_reaction_as(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_fragment_reaction_as(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_notification_as(p_actor uuid, p_user_id uuid, p_type text, p_fragment_id uuid DEFAULT NULL, p_comment_id uuid DEFAULT NULL, p_conversation_id uuid DEFAULT NULL) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.create_notification(p_user_id, p_type, p_fragment_id, p_comment_id, p_conversation_id);
END;
$$;
REVOKE ALL ON FUNCTION public.create_notification_as(uuid, uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_notification_as(uuid, uuid, text, uuid, uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.report_message_as(p_actor uuid, p_message_id uuid, p_reason text, p_details text DEFAULT NULL) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.report_message(p_message_id, p_reason, p_details);
END;
$$;
REVOKE ALL ON FUNCTION public.report_message_as(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_message_as(uuid, uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.accept_terms_as(p_actor uuid, p_terms_version text, p_privacy_version text) RETURNS timestamp with time zone
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.accept_terms(p_terms_version, p_privacy_version);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_terms_as(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_terms_as(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.review_blocked_dms_as(p_actor uuid, p_sender_id uuid) RETURNS integer
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.review_blocked_dms(p_sender_id);
END;
$$;
REVOKE ALL ON FUNCTION public.review_blocked_dms_as(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_blocked_dms_as(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.touch_activity_as(p_actor uuid) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  PERFORM public.touch_activity();
END;
$$;
REVOKE ALL ON FUNCTION public.touch_activity_as(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.touch_activity_as(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.reorder_profile_photos_as(p_actor uuid, p_ids uuid[]) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  PERFORM public.reorder_profile_photos(p_ids);
END;
$$;
REVOKE ALL ON FUNCTION public.reorder_profile_photos_as(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_profile_photos_as(uuid, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.leave_group_as(p_actor uuid, p_conversation_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.leave_group(p_conversation_id);
END;
$$;
REVOKE ALL ON FUNCTION public.leave_group_as(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_group_as(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.invite_to_group_as(p_actor uuid, p_conversation_id uuid, p_user_id uuid) RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  PERFORM public.act_as(p_actor);
  RETURN public.invite_to_group(p_conversation_id, p_user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.invite_to_group_as(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invite_to_group_as(uuid, uuid, uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. "Your scheduled post wasn't published": its community
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
    'like'::text, 'reaction'::text, 'comment'::text, 'reply'::text,
    'comment_reaction'::text, 'follow'::text, 'repost'::text, 'quote'::text,
    'message'::text, 'mention'::text, 'community_invite'::text,
    'community_join_approved'::text, 'community_join_rejected'::text,
    'appeal_approved'::text, 'appeal_rejected'::text, 'age_warning'::text,
    'moderation_action'::text, 'scheduled_unpublished'::text,
    'scheduled_unpublished_community'::text
  ]));

-- ----------------------------------------------------------------------------
-- 7. Marked sensitive while a reaction, repost or quote is being written
-- ----------------------------------------------------------------------------

-- Each takes a share lock on the post before checking it. One that started
-- first makes the edit wait, and the edit's cleanup then sees it; one that
-- started second waits, and sees the post as sensitive. SECURITY DEFINER:
-- clients have no UPDATE on fragments, which the lock needs.
CREATE OR REPLACE FUNCTION public.check_fragment_reaction() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_post record;
BEGIN
  SELECT f.is_sensitive, f.reactions_open, f.is_draft
    INTO v_post
    FROM fragments f
   WHERE f.id = NEW.fragment_id
     FOR SHARE;
  -- Row-level security did this while the trigger ran as the caller.
  IF NOT FOUND OR v_post.is_draft
     OR (auth.uid() IS NOT NULL AND NOT public.viewer_can_see_fragment(NEW.fragment_id)) THEN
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
REVOKE ALL ON FUNCTION public.check_fragment_reaction() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_quote() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF NEW.quote_of IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.quote_of IS DISTINCT FROM OLD.quote_of) THEN
    PERFORM 1 FROM fragments WHERE id = NEW.quote_of FOR SHARE;
    IF NOT public.fragment_is_repostable(NEW.quote_of) THEN
      RAISE EXCEPTION 'This post can''t be quoted' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_quote() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_repost() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_author uuid;
BEGIN
  SELECT user_id INTO v_author FROM fragments WHERE id = NEW.original_fragment_id FOR SHARE;
  IF v_author IS NULL OR NOT public.fragment_is_repostable(NEW.original_fragment_id) THEN
    RAISE EXCEPTION 'This post can''t be reposted' USING ERRCODE = '23514';
  END IF;
  IF v_author = NEW.user_id THEN
    RAISE EXCEPTION 'You can''t repost your own post' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM blocked_users b
              WHERE (b.blocker_id = v_author AND b.blocked_id = NEW.user_id)
                 OR (b.blocker_id = NEW.user_id AND b.blocked_id = v_author)) THEN
    RAISE EXCEPTION 'This post can''t be reposted' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_repost() FROM PUBLIC, anon, authenticated;

COMMIT;
