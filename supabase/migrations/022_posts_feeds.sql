-- ============================================================================
-- 022_posts_feeds
--
-- Phase F, prompt 23: posts and feeds.
--
--   1. fragments.edited_at: set when a live post's title or text changes
--      ("· edited"). Drafts and scheduled posts can change freely.
--   2. Reposts and quote posts.
--      * fragments.allow_reposts (default on): the author's "Allow reposts".
--      * fragments.quote_of: a quote post's original. No foreign key, on
--        purpose: when the original is deleted the quote keeps pointing at
--        it and shows "This post isn't available".
--      * Only public, non-anonymous, live posts that allow it can be
--        reposted or quoted (a trigger on each table checks), and you can't
--        repost your own post.
--      * reposts: written only by the server (service role) now; readable
--        only for posts the reader can see.
--      * notifications: 'quote' added.
--   3. feed_following_items(): Following with reposts. Posts by people you
--      follow, in communities you've joined and your own, plus posts that
--      people you follow (or you) reposted, shown once each: at the latest
--      repost by someone you follow ("Juno reposted"), else as the post.
--   4. Hot: hot_score(), hot_candidates() (the server ranks every few
--      minutes and caches it in Valkey) and feed_hot_visible() (each
--      reader's blocks, mutes, filtered tags and NSFW opt-in). Posts with an
--      open safety flag, report or review, or hidden by moderators, stay out.
--      profile_private.feed_tab takes 'hot'.
--   5. Mentions: notify_mentions() notifies the people a post or comment
--      mentions, unless either has blocked the other or they can't see the
--      post. A mention in an anonymous post (or an anonymous comment) comes
--      from "Anonymous". Once per person per post or comment.
--   6. fragment_post_extras(): what a post card needs beyond the post row
--      (edited, reposts, the quoted post's card), read as the viewer.
--   7. The people sheet gains a Reposts tab (fragment_people_all, counts).
--   8. Alt text: messages.media_alt, stories.cover_alt.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Edited posts
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS edited_at timestamp with time zone;

CREATE OR REPLACE FUNCTION public.mark_fragment_edited() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  -- Only a post that was already live, and still is: its words changed.
  IF OLD.is_draft = false
     AND OLD.published_at IS NOT NULL
     AND OLD.published_at <= now()
     AND NEW.is_draft = false
     AND (NEW.content IS DISTINCT FROM OLD.content
          OR COALESCE(NEW.title, '') IS DISTINCT FROM COALESCE(OLD.title, '')) THEN
    NEW.edited_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_fragment_edited() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_edited ON public.fragments;
CREATE TRIGGER trg_fragment_edited
  BEFORE UPDATE OF title, content ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.mark_fragment_edited();

-- ----------------------------------------------------------------------------
-- 2. Reposts and quote posts
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS allow_reposts boolean DEFAULT true NOT NULL;

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS quote_of uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_quote_not_self') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_quote_not_self CHECK (quote_of IS NULL OR quote_of <> id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_fragments_quote_of
  ON public.fragments USING btree (quote_of) WHERE quote_of IS NOT NULL;

-- Can this post be reposted or quoted right now? Public, by a named author,
-- live, not removed, and the author allows it.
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
  );
$$;

REVOKE ALL ON FUNCTION public.fragment_is_repostable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_is_repostable(uuid) TO authenticated, service_role;

-- Reposts: only of repostable posts, never your own, and not between people
-- where either has blocked the other.
CREATE OR REPLACE FUNCTION public.check_repost() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_author uuid;
BEGIN
  SELECT user_id INTO v_author FROM fragments WHERE id = NEW.original_fragment_id;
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

DROP TRIGGER IF EXISTS trg_check_repost ON public.reposts;
CREATE TRIGGER trg_check_repost
  BEFORE INSERT OR UPDATE OF original_fragment_id, user_id ON public.reposts
  FOR EACH ROW EXECUTE FUNCTION public.check_repost();

-- A quote post's original must be repostable when the quote is made (it can
-- change later: the card then says the post isn't available).
CREATE OR REPLACE FUNCTION public.check_quote() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF NEW.quote_of IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.quote_of IS DISTINCT FROM OLD.quote_of)
     AND NOT public.fragment_is_repostable(NEW.quote_of) THEN
    RAISE EXCEPTION 'This post can''t be quoted' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_quote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_check_quote ON public.fragments;
CREATE TRIGGER trg_check_quote
  BEFORE INSERT OR UPDATE OF quote_of ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.check_quote();

-- Writes go through the server (POST/PUT/DELETE /api/posts/:id/repost).
DROP POLICY IF EXISTS "Authenticated users can create reposts" ON public.reposts;
DROP POLICY IF EXISTS "Users can delete own reposts" ON public.reposts;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.reposts FROM anon, authenticated;
REVOKE ALL ON TABLE public.reposts FROM anon;
GRANT SELECT ON TABLE public.reposts TO authenticated;
GRANT ALL ON TABLE public.reposts TO service_role;

-- Reposts of posts the reader can see (fragments' row-level security).
DROP POLICY IF EXISTS "Anyone can view reposts" ON public.reposts;
DROP POLICY IF EXISTS "Read reposts of posts you can see" ON public.reposts;
CREATE POLICY "Read reposts of posts you can see"
  ON public.reposts FOR SELECT
  USING (EXISTS (SELECT 1 FROM fragments f WHERE f.id = reposts.original_fragment_id));

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
    'like'::text, 'reaction'::text, 'comment'::text, 'reply'::text,
    'comment_reaction'::text, 'follow'::text, 'repost'::text, 'quote'::text,
    'message'::text, 'mention'::text, 'community_invite'::text,
    'community_join_approved'::text, 'community_join_rejected'::text,
    'appeal_approved'::text, 'appeal_rejected'::text, 'age_warning'::text,
    'moderation_action'::text
  ]));

-- ----------------------------------------------------------------------------
-- 3. Following, with reposts
-- ----------------------------------------------------------------------------

-- Is this mute still on? (Timed mutes end at muted_until.)
CREATE OR REPLACE FUNCTION public.viewer_mutes(p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM muted_users mu
     WHERE mu.muter_id = auth.uid() AND mu.muted_id = p_user_id
       AND (mu.muted_until IS NULL OR mu.muted_until > now())
  );
$$;

REVOKE ALL ON FUNCTION public.viewer_mutes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.viewer_mutes(uuid) TO authenticated, service_role;

-- Has either the viewer or this person blocked the other?
CREATE OR REPLACE FUNCTION public.viewer_blocks_either(p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM blocked_users b
     WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_user_id)
        OR (b.blocker_id = p_user_id AND b.blocked_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.viewer_blocks_either(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.viewer_blocks_either(uuid) TO authenticated, service_role;

-- Newest first: (id, published_at, sort_at, reposted_by). sort_at is when
-- the entry happened (the post's publishing, or the repost); page with the
-- last row's (sort_at, id). Each post appears once. Runs as the caller.
CREATE OR REPLACE FUNCTION public.feed_following_items(
    p_before_at timestamp with time zone DEFAULT NULL,
    p_before_id uuid DEFAULT NULL,
    p_limit integer DEFAULT 20
) RETURNS TABLE (
    id uuid,
    published_at timestamp with time zone,
    sort_at timestamp with time zone,
    reposted_by uuid
)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  WITH me AS (
    SELECT auth.uid() AS id
  ), followed AS (
    SELECT fo.following_id AS user_id FROM follows fo, me WHERE fo.follower_id = me.id
  ), filtered_tags AS (
    SELECT public.viewer_filtered_tag_ids(false) AS tag_id
  ), shown_reposts AS (
    -- Reposts by people you follow (or you), of posts still repostable, the
    -- latest one per post.
    SELECT DISTINCT ON (r.original_fragment_id)
           r.original_fragment_id AS id, f.published_at, r.created_at AS sort_at, r.user_id AS reposted_by
      FROM reposts r
      JOIN fragments f ON f.id = r.original_fragment_id
      CROSS JOIN me
     WHERE (r.user_id IN (SELECT user_id FROM followed) OR r.user_id = me.id)
       AND r.created_at IS NOT NULL
       AND f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.published_at <= now()
       AND f.visibility = 'public'
       AND f.allow_reposts
       AND f.user_id <> public.anonymous_user_id()
       AND NOT public.viewer_blocks_either(f.user_id)
       AND NOT public.viewer_blocks_either(r.user_id)
       AND NOT public.viewer_mutes(f.user_id)
       AND NOT public.viewer_mutes(r.user_id)
       AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                        WHERE ft.fragment_id = f.id
                          AND ft.tag_id IN (SELECT tag_id FROM filtered_tags))
     ORDER BY r.original_fragment_id, r.created_at DESC, r.user_id DESC
  ), originals AS (
    SELECT f.id, f.published_at, f.published_at AS sort_at, NULL::uuid AS reposted_by
      FROM fragments f, me
     WHERE f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.published_at IS NOT NULL
       AND f.published_at <= now()
       AND (
         f.user_id = me.id
         OR f.id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = me.id)
         OR (
           f.visibility IS DISTINCT FROM 'ghost'
           AND (
             f.user_id IN (SELECT user_id FROM followed)
             OR f.community_id IN (
               SELECT m.community_id FROM community_members m
                WHERE m.user_id = me.id AND m.show_in_feed IS NOT FALSE)
           )
         )
       )
       AND NOT EXISTS (SELECT 1 FROM blocked_users b
                        WHERE b.blocker_id = me.id AND b.blocked_id = f.user_id)
       AND NOT public.viewer_mutes(f.user_id)
       AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                        WHERE ft.fragment_id = f.id
                          AND ft.tag_id IN (SELECT tag_id FROM filtered_tags))
       AND f.id NOT IN (SELECT sr.id FROM shown_reposts sr)
       AND (p_before_at IS NULL
            OR (f.published_at, f.id) < (p_before_at,
                                         COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     ORDER BY f.published_at DESC, f.id DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51)
  ), items AS (
    SELECT * FROM originals
    UNION ALL
    SELECT sr.id, sr.published_at, sr.sort_at, sr.reposted_by
      FROM shown_reposts sr
     WHERE p_before_at IS NULL
        OR (sr.sort_at, sr.id) < (p_before_at,
                                  COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
  )
  SELECT items.id, items.published_at, items.sort_at, items.reposted_by
    FROM items
   ORDER BY items.sort_at DESC, items.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51);
$$;

REVOKE ALL ON FUNCTION public.feed_following_items(timestamp with time zone, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_following_items(timestamp with time zone, uuid, integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Hot
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  ALTER TABLE public.profile_private DROP CONSTRAINT IF EXISTS profile_private_feed_tab_check;
  ALTER TABLE public.profile_private
    ADD CONSTRAINT profile_private_feed_tab_check
    CHECK (feed_tab IS NULL OR feed_tab = ANY (ARRAY['following'::text, 'hot'::text, 'discover'::text]));
END $$;

-- Reactions and comments from the last 24 hours, decaying with the post's
-- age, as packages/shared/src/feeds.ts hotScore(): (3·reactions +
-- 5·comments) / (hours old + 2)^1.5.
CREATE OR REPLACE FUNCTION public.hot_score(
    p_reactions bigint,
    p_comments bigint,
    p_published_at timestamp with time zone,
    p_as_of timestamp with time zone
) RETURNS double precision
    LANGUAGE sql
    IMMUTABLE
    AS $$
  SELECT (3 * COALESCE(p_reactions, 0) + 5 * COALESCE(p_comments, 0))::double precision
         / power(
             GREATEST(EXTRACT(EPOCH FROM (p_as_of - p_published_at))::double precision / 3600, 0) + 2,
             1.5);
$$;

GRANT EXECUTE ON FUNCTION public.hot_score(bigint, bigint, timestamp with time zone, timestamp with time zone)
  TO authenticated, service_role;

-- Posts waiting in the admin queue: a safety flag (keyword, self-harm) or a
-- quick report (posts_moderation), or a report from the flag form
-- (fragment_flags). Cleared when staff resolve or dismiss them.
-- (fragment_flag_resolutions isn't used: every report opens one there and
-- the queue never closes it.)
CREATE OR REPLACE FUNCTION public.fragments_under_review(p_ids uuid[]) RETURNS SETOF uuid
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT pm.post_id FROM posts_moderation pm
   WHERE pm.post_id = ANY (p_ids) AND pm.comment_id IS NULL
     AND pm.status IN ('pending', 'escalated')
  UNION
  SELECT ff.fragment_id FROM fragment_flags ff
   WHERE ff.fragment_id = ANY (p_ids) AND ff.status = 'pending';
$$;

REVOKE ALL ON FUNCTION public.fragments_under_review(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fragments_under_review(uuid[]) TO service_role;

-- Everyone's Hot ranking as of p_as_of: public, live posts from the last 48
-- hours with reactions or comments in the last 24 (the author's own don't
-- count), not removed and not under review. Rounded to 9 places, like
-- Discover, so cursors carry scores exactly. The server only (service role).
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
     AND NOT public.viewer_blocks_either(f.user_id)
     AND NOT public.viewer_mutes(f.user_id)
     AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                      WHERE ft.fragment_id = f.id
                        AND ft.tag_id IN (SELECT tag_id FROM hidden_tags));
$$;

REVOKE ALL ON FUNCTION public.feed_hot_visible(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.feed_hot_visible(uuid[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Mentions
-- ----------------------------------------------------------------------------

-- Could this person see this post? fragments' read policy, for someone
-- other than the caller (staff access aside).
CREATE OR REPLACE FUNCTION public.fragment_visible_to(p_fragment_id uuid, p_user_id uuid) RETURNS boolean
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
       AND (COALESCE(f.is_nsfw, false) = false
            OR COALESCE((SELECT pp.show_nsfw FROM profile_private pp WHERE pp.user_id = p_user_id), false))
       AND (
         f.user_id = p_user_id
         OR f.visibility IN ('public', 'ghost')
         OR (f.visibility = 'followers'
             AND EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = p_user_id AND x.following_id = f.user_id))
         OR (f.visibility = 'mutuals'
             AND EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = p_user_id AND x.following_id = f.user_id)
             AND EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = f.user_id AND x.following_id = p_user_id))
       )
  );
$$;

REVOKE ALL ON FUNCTION public.fragment_visible_to(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fragment_visible_to(uuid, uuid) TO service_role;

-- Notify the people @mentioned in a post (p_comment_id null) or a comment.
-- p_actor is the real writer (the server's caller); the notification comes
-- from "Anonymous" when the post or comment is anonymous. Skips: unknown
-- handles, the writer, the placeholder, anyone either side has blocked,
-- anyone who can't see the post, and anyone already notified for this post
-- or comment. Returns who was notified. Up to 20 handles.
CREATE OR REPLACE FUNCTION public.notify_mentions(
    p_actor uuid,
    p_fragment_id uuid,
    p_comment_id uuid,
    p_usernames text[]
) RETURNS SETOF uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anon constant uuid := public.anonymous_user_id();
  v_from uuid;
  v_post fragments%ROWTYPE;
  v_comment_user uuid;
  v_target uuid;
BEGIN
  IF p_actor IS NULL OR p_fragment_id IS NULL OR p_usernames IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO v_post FROM fragments WHERE id = p_fragment_id;
  IF NOT FOUND OR v_post.is_draft OR v_post.deleted_at IS NOT NULL
     OR v_post.published_at IS NULL OR v_post.published_at > now() THEN
    RETURN;
  END IF;

  IF p_comment_id IS NULL THEN
    -- The post's writer: its user, or (anonymous) its recorded author.
    IF v_post.user_id = p_actor THEN
      v_from := p_actor;
    ELSIF v_post.user_id = v_anon
          AND EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = p_fragment_id AND user_id = p_actor) THEN
      v_from := v_anon;
    ELSE
      RETURN;
    END IF;
  ELSE
    SELECT c.user_id INTO v_comment_user FROM fragment_comments c
     WHERE c.id = p_comment_id AND c.fragment_id = p_fragment_id AND c.deleted_at IS NULL;
    IF v_comment_user IS NULL THEN
      RETURN;
    ELSIF v_comment_user = p_actor THEN
      v_from := p_actor;
    ELSIF v_comment_user = v_anon
          AND EXISTS (SELECT 1 FROM comment_authors WHERE comment_id = p_comment_id AND user_id = p_actor) THEN
      v_from := v_anon;
    ELSE
      RETURN;
    END IF;
  END IF;

  FOR v_target IN
    SELECT DISTINCT p.id
      FROM unnest(p_usernames[1:20]) AS u(name)
      JOIN profiles p ON lower(p.username) = lower(u.name)
     WHERE p.id <> p_actor
       AND p.id <> v_anon
       AND COALESCE(p.account_status, 'active') NOT IN ('banned', 'deactivated', 'deleted')
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM blocked_users b
       WHERE (b.blocker_id = v_target AND b.blocked_id = p_actor)
          OR (b.blocker_id = p_actor AND b.blocked_id = v_target));
    CONTINUE WHEN NOT public.fragment_visible_to(p_fragment_id, v_target);
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM notifications n
       WHERE n.user_id = v_target AND n.type = 'mention'
         AND n.fragment_id = p_fragment_id
         AND n.comment_id IS NOT DISTINCT FROM p_comment_id);
    INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id)
    VALUES (v_target, v_from, 'mention', p_fragment_id, p_comment_id);
    RETURN NEXT v_target;
  END LOOP;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_mentions(uuid, uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_mentions(uuid, uuid, uuid, text[]) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Post card extras
-- ----------------------------------------------------------------------------

-- For each post the caller can see: who can see it, when it was edited, reposts (allowed,
-- yours, how many) and, for a quote post, its original's card. The original
-- is "available" only if the caller can see it (row-level security), it's
-- live and not removed, it isn't anonymous, and neither of you has blocked
-- the other. Runs as the caller.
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
-- 7. People sheet: Reposts
-- ----------------------------------------------------------------------------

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
      FROM reposts r, post
     WHERE p_tab = 'reposts'
       AND r.original_fragment_id = post.id
    UNION ALL
    SELECT r.user_id, r.created_at
      FROM fragment_reactions r, post
     WHERE p_tab NOT IN ('comments', 'reposts')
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
     UNION ALL
     SELECT 'reposts'
   ) t
   WHERE f.id = p_fragment_id AND f.is_draft = false
   GROUP BY f.id;
$$;

REVOKE ALL ON FUNCTION public.fragment_people_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fragment_people_counts(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Alt text
-- ----------------------------------------------------------------------------

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_alt text;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS cover_alt text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_media_alt_length') THEN
    ALTER TABLE public.messages
      ADD CONSTRAINT messages_media_alt_length CHECK (media_alt IS NULL OR char_length(media_alt) <= 1000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stories_cover_alt_length') THEN
    ALTER TABLE public.stories
      ADD CONSTRAINT stories_cover_alt_length CHECK (cover_alt IS NULL OR char_length(cover_alt) <= 1000);
  END IF;
END $$;

COMMIT;
