-- ============================================================================
-- 033_scheduled_posts
--
-- Phase F, prompt 36 (F.36), robustness fixes from
-- docs/audits/f30-f33-review.md. Runs after 032 and just BEFORE the F.36
-- site is deployed: from here on only that site's job releases scheduled
-- posts, so deploy it straight after (a post due in between waits for it).
-- 034 runs after the deploy.
--
--   1. A scheduled post is stored as one: is_draft = true, scheduled_for =
--      when it's due, published_at = null. Everything that reads posts
--      already leaves drafts out, so only its writer can read it until
--      release_scheduled_post() publishes it. Rows scheduled the old way (a
--      published_at in the future) are converted, and so is anything the
--      site before F.36 still writes that way.
--   2. release_scheduled_post(): checks the writer may still post in the
--      community, the quoted post can still be quoted and crisis wording has
--      an answer, then publishes with published_at = now(). One
--      transaction, and only if the post is at the revision the job read.
--      "No" sends it back to drafts and tells the writer. An error changes
--      nothing, so the next run tries again (note_release_failure() counts).
--   3. Feeds and the read policies no longer compare published_at to now().
--   4. fragments_tags: readable only for posts the viewer can see.
--   5. react_to_fragment_as(): sets a reaction and returns the post's new
--      counts from the same transaction.
--   6. start_conversation_as(): a conversation and its members in one step,
--      with the message rules, for the server (034 closes direct writes).
--
-- One transaction; safe to run more than once. Run again after 034, it
-- brings back 1's conversion in place of 034's stricter rule: run 034 again.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. The scheduled state
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS scheduled_for timestamp with time zone,
  ADD COLUMN IF NOT EXISTS sensitive_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS release_failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS announce_pending boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.fragments.scheduled_for IS
  'When a scheduled post is due. Set only while it waits (is_draft, no published_at); release_scheduled_post() clears it.';
COMMENT ON COLUMN public.fragments.sensitive_confirmed IS
  'Scheduled posts only: the writer was asked about crisis wording and chose "Post as is". Cleared when it goes up.';
COMMENT ON COLUMN public.fragments.release_failures IS
  'Scheduled posts only: runs of the job in a row that failed with an error.';
COMMENT ON COLUMN public.fragments.announce_pending IS
  'Just released: its mentions, quote and follower notices are still to be sent by the job.';

CREATE INDEX IF NOT EXISTS idx_fragments_scheduled
  ON public.fragments (scheduled_for) WHERE scheduled_for IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fragments_announce
  ON public.fragments (published_at) WHERE announce_pending;

-- Keeps the three states apart. Named to fire before the other BEFORE
-- triggers, which read is_draft (an anonymous post keeps its writer's id
-- until it's up).
CREATE OR REPLACE FUNCTION public.fragment_schedule_state() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NOT COALESCE(NEW.is_draft, false) THEN
    IF NEW.published_at > now() + interval '1 minute' THEN
      -- The site before F.36 schedules this way (it asked about crisis
      -- wording first). 034 takes this out.
      NEW.is_draft := true;
      NEW.scheduled_for := NEW.published_at;
      NEW.published_at := NULL;
      NEW.sensitive_confirmed := true;
      NEW.release_failures := 0;
      RETURN NEW;
    END IF;
    -- Up now: never scheduled, and never dated ahead (the server's clock).
    IF NEW.published_at > now()
       OR (NEW.published_at IS NULL AND (TG_OP = 'INSERT' OR COALESCE(OLD.is_draft, false))) THEN
      NEW.published_at := now();
    END IF;
    NEW.scheduled_for := NULL;
  END IF;
  IF NEW.scheduled_for IS NULL THEN
    NEW.sensitive_confirmed := false;
    NEW.release_failures := 0;
  ELSE
    NEW.published_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fragment_schedule_state() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS auto_fragment_schedule ON public.fragments;
CREATE TRIGGER auto_fragment_schedule
  BEFORE INSERT OR UPDATE ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.fragment_schedule_state();

-- As in 031, with scheduled_for.
CREATE OR REPLACE FUNCTION public.bump_fragment_revision() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NEW.revision IS DISTINCT FROM OLD.revision
     OR (NEW.title, NEW.content, NEW.comments_open, NEW.reactions_open, NEW.is_draft, NEW.published_at,
         NEW.visibility, NEW.is_anonymous, NEW.allow_reposts, NEW.is_sensitive, NEW.quote_of,
         NEW.series_slug, NEW.series_title, NEW.series_position, NEW.story_id, NEW.deleted_at, NEW.scheduled_for)
        IS DISTINCT FROM
        (OLD.title, OLD.content, OLD.comments_open, OLD.reactions_open, OLD.is_draft, OLD.published_at,
         OLD.visibility, OLD.is_anonymous, OLD.allow_reposts, OLD.is_sensitive, OLD.quote_of,
         OLD.series_slug, OLD.series_title, OLD.series_position, OLD.story_id, OLD.deleted_at, OLD.scheduled_for)
     OR (NEW.story_id IS NULL
         AND (NEW.is_nsfw, NEW.content_warning, NEW.community_id)
             IS DISTINCT FROM (OLD.is_nsfw, OLD.content_warning, OLD.community_id)) THEN
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bump_fragment_revision() FROM PUBLIC, anon, authenticated;

-- Posts already scheduled (removed ones too: they stay removed).
UPDATE public.fragments
   SET is_draft = true, scheduled_for = published_at, published_at = NULL, sensitive_confirmed = true
 WHERE NOT COALESCE(is_draft, false) AND published_at > now();

ALTER TABLE public.fragments DROP CONSTRAINT IF EXISTS fragments_scheduled_state;
ALTER TABLE public.fragments ADD CONSTRAINT fragments_scheduled_state
  CHECK (scheduled_for IS NULL OR (is_draft IS TRUE AND published_at IS NULL));

-- ----------------------------------------------------------------------------
-- 2. Release
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'like', 'reaction', 'comment', 'reply', 'comment_reaction', 'follow',
    'repost', 'quote', 'message', 'mention',
    'community_invite', 'community_join_approved', 'community_join_rejected',
    'appeal_approved', 'appeal_rejected', 'age_warning', 'moderation_action',
    'scheduled_unpublished', 'scheduled_unpublished_community', 'scheduled_unpublished_sensitive'
  ));

-- What happened: 'published'; 'quote', 'community' or 'sensitive' (back in
-- the writer's drafts, and they're told why); 'changed' (edited, deleted or
-- already released since the job read it) or 'not_due': nothing done.
-- p_crisis: the server found crisis wording in this revision's text.
CREATE OR REPLACE FUNCTION public.release_scheduled_post(p_id uuid, p_revision integer, p_crisis boolean)
    RETURNS text
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_post fragments%ROWTYPE;
  v_quote uuid;
  v_quoted_author uuid;
  v_permission text;
  v_role text;
  v_why text;
BEGIN
  -- The quoted post first, as check_quote() and marking it sensitive do, so
  -- neither can slip in between the check and the release.
  SELECT quote_of INTO v_quote FROM fragments WHERE id = p_id;
  IF v_quote IS NOT NULL THEN
    SELECT user_id INTO v_quoted_author FROM fragments WHERE id = v_quote FOR SHARE;
  END IF;

  SELECT * INTO v_post FROM fragments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_post.scheduled_for IS NULL OR v_post.deleted_at IS NOT NULL
     OR v_post.revision IS DISTINCT FROM p_revision
     OR v_post.quote_of IS DISTINCT FROM v_quote THEN
    RETURN 'changed';
  END IF;
  IF v_post.scheduled_for > now() THEN
    RETURN 'not_due';
  END IF;

  IF v_post.community_id IS NOT NULL THEN
    SELECT COALESCE(c.post_permission, 'members') INTO v_permission
      FROM communities c WHERE c.id = v_post.community_id;
    SELECT m.role INTO v_role
      FROM community_members m
     WHERE m.community_id = v_post.community_id AND m.user_id = v_post.user_id
       FOR SHARE;
    IF v_permission IS NULL OR v_role IS NULL
       OR (v_permission = 'mods' AND v_role NOT IN ('admin', 'moderator'))
       OR EXISTS (SELECT 1 FROM community_bans b
                   WHERE b.community_id = v_post.community_id AND b.user_id = v_post.user_id
                     AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
      v_why := 'community';
    END IF;
  END IF;

  IF v_why IS NULL AND v_quote IS NOT NULL
     AND (v_quoted_author IS NULL
          OR NOT public.fragment_is_repostable(v_quote)
          OR EXISTS (SELECT 1 FROM blocked_users b
                      WHERE (b.blocker_id = v_quoted_author AND b.blocked_id = v_post.user_id)
                         OR (b.blocker_id = v_post.user_id AND b.blocked_id = v_quoted_author))) THEN
    v_why := 'quote';
  END IF;

  IF v_why IS NULL AND p_crisis AND NOT v_post.is_sensitive AND NOT v_post.sensitive_confirmed THEN
    v_why := 'sensitive';
  END IF;

  IF v_why IS NOT NULL THEN
    UPDATE fragments SET scheduled_for = NULL WHERE id = p_id;
    INSERT INTO notifications (user_id, type, fragment_id)
    VALUES (v_post.user_id,
            CASE v_why WHEN 'quote' THEN 'scheduled_unpublished'
                       WHEN 'community' THEN 'scheduled_unpublished_community'
                       ELSE 'scheduled_unpublished_sensitive' END,
            p_id);
    RETURN v_why;
  END IF;

  UPDATE fragments
     SET is_draft = false, scheduled_for = NULL, published_at = now(), announce_pending = true
   WHERE id = p_id;
  RETURN 'published';
END;
$$;
REVOKE ALL ON FUNCTION public.release_scheduled_post(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_scheduled_post(uuid, integer, boolean) TO service_role;

-- A run that failed with an error. Returns how many in a row (null: it was
-- changed or released meanwhile).
CREATE OR REPLACE FUNCTION public.note_release_failure(p_id uuid, p_revision integer) RETURNS integer
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
    AS $$
  UPDATE fragments SET release_failures = release_failures + 1
   WHERE id = p_id AND scheduled_for IS NOT NULL AND revision = p_revision
  RETURNING release_failures;
$$;
REVOKE ALL ON FUNCTION public.note_release_failure(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.note_release_failure(uuid, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. No more comparing with the clock
-- ----------------------------------------------------------------------------
-- Each as before (029, 031, 022, 023, 009, 006), without "published_at <=
-- now()". feed_discover() and hot_candidates() keep "<= as_of": that's the
-- page's snapshot, not a schedule.

DROP POLICY IF EXISTS "Read fragments the viewer is allowed to see" ON public.fragments;
CREATE POLICY "Read fragments the viewer is allowed to see"
  ON public.fragments FOR SELECT
  USING (
    user_id = auth.uid()
    OR id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
    OR (is_draft = false AND (SELECT public.is_site_staff()))
    OR (
      is_draft = false
      AND deleted_at IS NULL
      AND (COALESCE(is_nsfw, false) = false OR (SELECT public.viewer_shows_nsfw()))
      AND (
        visibility IN ('public', 'ghost')
        OR (visibility = 'followers'
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id))
        OR (visibility = 'mutuals'
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id)
            AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = fragments.user_id AND f.following_id = auth.uid()))
      )
    )
  );

DROP POLICY IF EXISTS "Read stories the viewer is allowed to see" ON public.stories;
CREATE POLICY "Read stories the viewer is allowed to see"
  ON public.stories FOR SELECT
  USING (
    user_id = auth.uid()
    OR (SELECT public.is_site_staff())
    OR (
      (is_nsfw = false OR (SELECT public.viewer_shows_nsfw()))
      AND EXISTS (SELECT 1 FROM fragments f
                   WHERE f.story_id = stories.id AND f.is_draft = false AND f.deleted_at IS NULL)
    )
  );

CREATE OR REPLACE FUNCTION public.viewer_can_see_fragment(p_fragment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.fragment_is_repostable(p_fragment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM fragments f
     WHERE f.id = p_fragment_id
       AND f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.published_at IS NOT NULL
       AND f.visibility = 'public'
       AND f.user_id <> public.anonymous_user_id()
       AND f.allow_reposts
       AND NOT f.is_sensitive
  );
$function$;

CREATE OR REPLACE FUNCTION public.fragment_visible_to(p_fragment_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM fragments f
     WHERE f.id = p_fragment_id
       AND f.is_draft = false
       AND f.deleted_at IS NULL
       AND f.published_at IS NOT NULL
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
$function$;

CREATE OR REPLACE FUNCTION public.feed_following(p_before_published_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, published_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT f.id, f.published_at
    FROM fragments f
   WHERE f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.published_at IS NOT NULL
     AND (
       f.user_id = auth.uid()
       OR f.id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
       OR (
         f.visibility IS DISTINCT FROM 'ghost'
         AND (
           -- Anonymous posts belong to the placeholder, which nobody
           -- follows: a followed author's anonymous posts never match here.
           f.user_id IN (SELECT fo.following_id FROM follows fo WHERE fo.follower_id = auth.uid())
           OR f.community_id IN (
             SELECT m.community_id FROM community_members m
              WHERE m.user_id = auth.uid() AND m.show_in_feed IS NOT FALSE)
         )
       )
     )
     AND NOT EXISTS (SELECT 1 FROM blocked_users b
                      WHERE b.blocker_id = auth.uid() AND b.blocked_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users mu
                      WHERE mu.muter_id = auth.uid() AND mu.muted_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                      WHERE ft.fragment_id = f.id
                        AND ft.tag_id IN (SELECT public.viewer_filtered_tag_ids(false)))
     AND (p_before_published_at IS NULL
          OR (f.published_at, f.id) < (p_before_published_at,
                                       COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   ORDER BY f.published_at DESC, f.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 51);
$function$;

CREATE OR REPLACE FUNCTION public.feed_following_items(p_before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, published_at timestamp with time zone, sort_at timestamp with time zone, reposted_by uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
       AND f.published_at IS NOT NULL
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
$function$;

CREATE OR REPLACE FUNCTION public.feed_hot_visible(p_ids uuid[])
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH hidden_tags AS (
    SELECT public.viewer_filtered_tag_ids(true) AS tag_id
  )
  SELECT f.id
    FROM fragments f
   WHERE f.id = ANY (p_ids[1:200])
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.visibility = 'public'
     AND f.published_at IS NOT NULL
     AND NOT f.is_sensitive
     AND NOT public.viewer_blocks_either(f.user_id)
     AND NOT public.viewer_mutes(f.user_id)
     AND NOT EXISTS (SELECT 1 FROM fragments_tags ft
                      WHERE ft.fragment_id = f.id
                        AND ft.tag_id IN (SELECT tag_id FROM hidden_tags));
$function$;

CREATE OR REPLACE FUNCTION public.fragment_post_extras(p_fragment_ids uuid[])
 RETURNS TABLE(fragment_id uuid, visibility text, edited_at timestamp with time zone, allow_reposts boolean, viewer_reposted boolean, repost_count integer, quote_of uuid, quote_available boolean, quote_author_id uuid, quote_username text, quote_display_name text, quote_avatar_url text, quote_title text, quote_excerpt text, quote_published_at timestamp with time zone, quote_content_warning text, quote_is_nsfw boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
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
          AND q.published_at IS NOT NULL
          AND q.user_id <> public.anonymous_user_id()
          AND NOT public.viewer_blocks_either(q.user_id)
    LEFT JOIN profiles qp ON qp.id = q.user_id
   WHERE f.id = ANY (p_fragment_ids[1:200]);
$function$;

CREATE OR REPLACE FUNCTION public.welcome_communities(p_limit integer DEFAULT 3)
 RETURNS TABLE(id uuid, recent_posts bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT c.id, COUNT(f.id) AS recent_posts
    FROM communities c
    LEFT JOIN fragments f
      ON f.community_id = c.id
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.published_at > now() - interval '14 days'
   WHERE auth.uid() IS NOT NULL
     AND COALESCE(c.join_type, 'open') <> 'paid'
     AND (COALESCE(c.is_nsfw, false) = false OR public.viewer_shows_nsfw())
     AND NOT EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = auth.uid())
     AND NOT EXISTS (
       SELECT 1 FROM community_bans b
        WHERE b.community_id = c.id AND b.user_id = auth.uid()
          AND (b.expires_at IS NULL OR b.expires_at > now())
     )
   GROUP BY c.id, c.member_count
   ORDER BY COUNT(f.id) DESC, c.member_count DESC NULLS LAST, c.id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 20);
$function$;

CREATE OR REPLACE FUNCTION public.welcome_people(p_limit integer DEFAULT 3)
 RETURNS TABLE(id uuid, recent_posts bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT f.user_id AS id, COUNT(*) AS recent_posts
    FROM fragments f
    JOIN profiles p ON p.id = f.user_id
   WHERE auth.uid() IS NOT NULL
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND f.visibility = 'public'
     AND f.published_at > now() - interval '7 days'
     AND (COALESCE(f.is_nsfw, false) = false OR public.viewer_shows_nsfw())
     AND f.user_id <> auth.uid()
     AND f.user_id <> public.anonymous_user_id()
     AND p.username IS NOT NULL
     AND COALESCE(p.account_status, 'active') = 'active'
     AND NOT EXISTS (SELECT 1 FROM follows x WHERE x.follower_id = auth.uid() AND x.following_id = f.user_id)
     AND NOT EXISTS (SELECT 1 FROM muted_users x WHERE x.muter_id = auth.uid() AND x.muted_id = f.user_id)
     -- Past row-level security: you can't read who blocked you.
     AND NOT public.viewer_blocks_either(f.user_id)
   GROUP BY f.user_id
   ORDER BY COUNT(*) DESC, max(f.published_at) DESC, f.user_id
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 20);
$function$;

CREATE OR REPLACE FUNCTION public.admin_headline_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Australia/Brisbane')::date;
  v_out jsonb := '{}'::jsonb;
  v_days integer;
  v_label text;
  v_from_day date;
  v_from timestamptz;
BEGIN
  FOREACH v_days IN ARRAY ARRAY[1, 7, 30] LOOP
    v_label := CASE v_days WHEN 1 THEN 'today' WHEN 7 THEN 'week' ELSE 'month' END;
    v_from_day := v_today - (v_days - 1);
    v_from := (v_from_day::timestamp AT TIME ZONE 'Australia/Brisbane');

    v_out := v_out || jsonb_build_object(v_label, jsonb_build_object(
      'days', v_days,
      'signups', (SELECT count(*) FROM profiles WHERE created_at >= v_from),
      'active_users', (SELECT count(DISTINCT user_id) FROM user_activity_days WHERE day >= v_from_day),
      'avg_daily_active', (SELECT round(count(*)::numeric / v_days, 1)
                             FROM user_activity_days WHERE day >= v_from_day),
      'posts', (SELECT count(*) FROM fragments
                 WHERE is_draft = false
                   AND published_at >= v_from),
      'reports_opened', (SELECT count(*) FROM moderation_report_items WHERE created_at >= v_from),
      'reports_resolved', (SELECT count(*) FROM moderation_report_items
                            WHERE NOT is_open AND resolved_at >= v_from),
      'median_minutes_to_resolve', (
        SELECT round((percentile_cont(0.5) WITHIN GROUP (
                 ORDER BY extract(epoch FROM (resolved_at - created_at)) / 60.0))::numeric, 0)
          FROM moderation_report_items
         WHERE NOT is_open AND resolved_at >= v_from AND resolved_at >= created_at)
    ));
  END LOOP;

  RETURN v_out || jsonb_build_object(
    'open_reports', (SELECT count(*) FROM moderation_report_items WHERE is_open),
    'oldest_open_at', (SELECT min(created_at) FROM moderation_report_items WHERE is_open)
  );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 4. Tags
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read fragment tags" ON public.fragments_tags;
DROP POLICY IF EXISTS "Read tags on posts you can see" ON public.fragments_tags;
CREATE POLICY "Read tags on posts you can see"
  ON public.fragments_tags FOR SELECT
  -- The fragments policy decides (a draft's: its writer only).
  USING (EXISTS (SELECT 1 FROM fragments f WHERE f.id = fragments_tags.fragment_id));

-- ----------------------------------------------------------------------------
-- 5. Reactions: the new counts with the write
-- ----------------------------------------------------------------------------

-- `previous`: the reaction it replaced (null: none), so only a change
-- notifies the author.
CREATE OR REPLACE FUNCTION public.react_to_fragment_as(p_actor uuid, p_fragment_id uuid, p_reaction text)
    RETURNS TABLE(previous text, is_sensitive boolean, total integer, top jsonb, viewer_reaction text, viewer_count integer)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
#variable_conflict use_column
DECLARE
  v_previous text;
BEGIN
  PERFORM public.act_as(p_actor);
  SELECT r.reaction_key INTO v_previous
    FROM fragment_reactions r
   WHERE r.fragment_id = p_fragment_id AND r.user_id = p_actor
     FOR UPDATE;
  PERFORM public.set_fragment_reaction_as(p_actor, p_fragment_id, p_reaction);
  RETURN QUERY
    SELECT v_previous, s.is_sensitive, s.total, s.top, s.viewer_reaction, s.viewer_count
      FROM public.fragment_reaction_summaries(ARRAY[p_fragment_id]) s;
END;
$$;
REVOKE ALL ON FUNCTION public.react_to_fragment_as(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.react_to_fragment_as(uuid, uuid, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Starting a conversation
-- ----------------------------------------------------------------------------

-- The rules set_conversation_participant_status() applies to clients: the
-- people added may refuse (42501), and in a group anyone who doesn't follow
-- you gets an invite. Whether a 1:1 is a request is decided as before
-- (conversation_auto_accepts()).
CREATE OR REPLACE FUNCTION public.start_conversation_as(p_actor uuid, p_user_ids uuid[], p_is_group boolean, p_title text)
    RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_id uuid;
  v_user uuid;
  v_perm text;
BEGIN
  PERFORM public.act_as(p_actor);
  INSERT INTO conversations (title, is_group, last_message_at, initiated_by, is_accepted)
  VALUES (CASE WHEN p_is_group THEN p_title END, COALESCE(p_is_group, false), now(), p_actor, false)
  RETURNING id INTO v_id;
  INSERT INTO conversation_participants (conversation_id, user_id, status) VALUES (v_id, p_actor, 'accepted');

  FOR v_user IN SELECT DISTINCT u FROM unnest(p_user_ids) u WHERE u <> p_actor LOOP
    v_perm := public.message_permission(v_user);
    IF v_perm = 'blocked' THEN
      RAISE EXCEPTION 'Message blocked: a block is in effect with this user' USING ERRCODE = '42501';
    ELSIF v_perm = 'followers_only' THEN
      RAISE EXCEPTION 'This user only accepts messages from people they follow' USING ERRCODE = '42501';
    ELSIF v_perm NOT IN ('ok', 'follows_you') THEN
      RAISE EXCEPTION 'This user isn''t accepting messages' USING ERRCODE = '42501';
    END IF;
    INSERT INTO conversation_participants (conversation_id, user_id, status)
    VALUES (v_id, v_user, CASE WHEN p_is_group AND v_perm <> 'follows_you' THEN 'pending' ELSE 'accepted' END);
  END LOOP;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.start_conversation_as(uuid, uuid[], boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_conversation_as(uuid, uuid[], boolean, text) TO service_role;

COMMIT;
