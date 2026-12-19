-- ============================================================================
-- 035_plus_perks
--
-- Phase G, prompt 1 (G.1): Ostracon+ perks. Runs after 034 and BEFORE the
-- G.1 site is deployed: it only adds things, so the F.36 site keeps working
-- on it (from here on its job also holds suspended writers' posts).
--
--   1. grant_plus() / remove_plus(): staff give a person Ostracon+ (with an
--      end date or none) and take it back, with the audit log row in the
--      same transaction. A grant is a subscription with no Stripe ids (the
--      ones added by hand before this count too); package_id may now be
--      null, for grants only.
--   2. profiles.profile_colour, profile_private.reader_theme/reader_font.
--   3. pinned_posts and pin_post(): up to 3 of your own public posts.
--   4. saved_collections and saved_collection_items: folders inside Saved,
--      readable by their owner only.
--   5. story_stats(): counts for a story's author. Anything under 5 leaves
--      the database as null.
--   6. Scheduled posts: held while the writer is suspended or banned
--      (release_scheduled_post() answers 'held', due_scheduled_posts()
--      leaves them out); back to drafts, with a notification, when their
--      community is deleted; unschedule_posts_of() for staff.
--
-- Nothing here is undone when Ostracon+ ends: whether a colour, a pin or a
-- reader theme shows is decided from is_supporter() each time it's read.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Grants
-- ----------------------------------------------------------------------------

ALTER TABLE public.subscriptions ALTER COLUMN package_id DROP NOT NULL;
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_package_or_grant;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_package_or_grant
  CHECK (package_id IS NOT NULL OR (stripe_subscription_id IS NULL AND stripe_checkout_id IS NULL));

COMMENT ON TABLE public.subscriptions IS
  'Ostracon+ support. Rows with no Stripe ids are granted by staff (grant_plus()).';

-- Ends the grants someone has now. Returns how many. Paid ones are Stripe's.
CREATE OR REPLACE FUNCTION public.end_plus_grants(p_target_id uuid) RETURNS integer
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_n integer;
BEGIN
  UPDATE subscriptions
     SET status = 'cancelled', cancelled_at = now()
   WHERE profile_id = p_target_id
     AND stripe_subscription_id IS NULL AND stripe_checkout_id IS NULL
     AND status IN ('active', 'past_due')
     AND (current_period_end IS NULL OR current_period_end > now());
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- p_until null: no end. A grant they already have is replaced.
CREATE OR REPLACE FUNCTION public.grant_plus(
    p_actor_id uuid,
    p_target_id uuid,
    p_until timestamp with time zone,
    p_reason text DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_replaced integer;
BEGIN
  IF p_until IS NOT NULL AND p_until <= now() THEN
    RAISE EXCEPTION 'The end date must be in the future' USING ERRCODE = '22023';
  END IF;
  IF p_target_id = public.anonymous_user_id() THEN
    RAISE EXCEPTION 'That is not a person' USING ERRCODE = '22023';
  END IF;
  -- Two admins at once: one grant.
  PERFORM 1 FROM profiles WHERE id = p_target_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile % not found', p_target_id USING ERRCODE = 'P0002';
  END IF;

  v_replaced := public.end_plus_grants(p_target_id);
  INSERT INTO subscriptions (profile_id, status, current_period_start, current_period_end)
  VALUES (p_target_id, 'active', now(), p_until);
  INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
  VALUES (p_actor_id, 'plus.grant', 'user', p_target_id::text, p_reason,
          jsonb_build_object('until', p_until, 'replaced', v_replaced > 0));
END;
$$;

-- False: they had no grant (nothing is logged).
CREATE OR REPLACE FUNCTION public.remove_plus(
    p_actor_id uuid,
    p_target_id uuid,
    p_reason text DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  PERFORM 1 FROM profiles WHERE id = p_target_id FOR NO KEY UPDATE;
  IF public.end_plus_grants(p_target_id) = 0 THEN
    RETURN false;
  END IF;
  INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
  VALUES (p_actor_id, 'plus.remove', 'user', p_target_id::text, p_reason, '{}'::jsonb);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.end_plus_grants(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_plus(uuid, uuid, timestamp with time zone, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_plus(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_plus_grants(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_plus(uuid, uuid, timestamp with time zone, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.remove_plus(uuid, uuid, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Profile colour, reader theme and font
-- ----------------------------------------------------------------------------
-- The ids live in packages/shared (profile-colours.ts, reader-style.ts); an
-- unknown one reads as the default.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_colour text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_profile_colour_length;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_profile_colour_length
  CHECK (char_length(profile_colour) <= 20);
COMMENT ON COLUMN public.profiles.profile_colour IS
  'Ostracon+: the colour they chose. Shown only while is_supporter(id).';

ALTER TABLE public.profile_private
  ADD COLUMN IF NOT EXISTS reader_theme text,
  ADD COLUMN IF NOT EXISTS reader_font text;
ALTER TABLE public.profile_private DROP CONSTRAINT IF EXISTS profile_private_reader_style_length;
ALTER TABLE public.profile_private ADD CONSTRAINT profile_private_reader_style_length
  CHECK (char_length(reader_theme) <= 20 AND char_length(reader_font) <= 20);

-- ----------------------------------------------------------------------------
-- 3. Pinned posts
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.pinned_posts (
    user_id uuid NOT NULL,
    fragment_id uuid NOT NULL,
    pinned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pinned_posts_pkey PRIMARY KEY (user_id, fragment_id),
    CONSTRAINT pinned_posts_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT pinned_posts_fragment_id_fkey
      FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_pinned_posts_fragment ON public.pinned_posts USING btree (fragment_id);

-- Others see pins through the server, which checks is_supporter().
ALTER TABLE public.pinned_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pinned_posts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.pinned_posts TO authenticated;
GRANT ALL ON TABLE public.pinned_posts TO service_role;
DROP POLICY IF EXISTS "Read your own pins" ON public.pinned_posts;
CREATE POLICY "Read your own pins" ON public.pinned_posts FOR SELECT USING (user_id = auth.uid());

-- 'pinned' (also if it was already), 'full', 'not_allowed' (not yours, or
-- not public) or 'plus_required'. Anonymous posts are never their writer's
-- here: a pin would say who wrote it.
CREATE OR REPLACE FUNCTION public.pin_post(p_user_id uuid, p_fragment_id uuid) RETURNS text
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NOT public.is_supporter(p_user_id) THEN
    RETURN 'plus_required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pin_post'), hashtext(p_user_id::text));
  -- (Locked, so it can't stop being public in between.)
  PERFORM 1 FROM fragments f
    WHERE f.id = p_fragment_id AND f.user_id = p_user_id AND f.visibility = 'public'
      AND f.is_draft = false AND f.deleted_at IS NULL AND NOT COALESCE(f.is_anonymous, false)
    FOR SHARE;
  IF NOT FOUND THEN
    RETURN 'not_allowed';
  END IF;
  IF EXISTS (SELECT 1 FROM pinned_posts WHERE user_id = p_user_id AND fragment_id = p_fragment_id) THEN
    RETURN 'pinned';
  END IF;
  IF (SELECT count(*) FROM pinned_posts WHERE user_id = p_user_id) >= 3 THEN
    RETURN 'full';
  END IF;
  INSERT INTO pinned_posts (user_id, fragment_id) VALUES (p_user_id, p_fragment_id);
  RETURN 'pinned';
END;
$$;
REVOKE ALL ON FUNCTION public.pin_post(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pin_post(uuid, uuid) TO service_role;

-- A post that's no longer public (or was removed) is unpinned for good.
CREATE OR REPLACE FUNCTION public.unpin_hidden_fragment() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  DELETE FROM pinned_posts WHERE fragment_id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.unpin_hidden_fragment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragments_unpin ON public.fragments;
CREATE TRIGGER trg_fragments_unpin
  AFTER UPDATE OF visibility, is_draft, deleted_at, is_anonymous, user_id ON public.fragments
  FOR EACH ROW
  WHEN (NEW.visibility IS DISTINCT FROM 'public' OR NEW.is_draft OR NEW.deleted_at IS NOT NULL
        OR NEW.is_anonymous OR NEW.user_id IS DISTINCT FROM OLD.user_id)
  EXECUTE FUNCTION public.unpin_hidden_fragment();

-- ----------------------------------------------------------------------------
-- 4. Collections
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.saved_collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT saved_collections_pkey PRIMARY KEY (id),
    CONSTRAINT saved_collections_owner_key UNIQUE (id, user_id),
    CONSTRAINT saved_collections_name_length CHECK (char_length(name) BETWEEN 1 AND 40),
    CONSTRAINT saved_collections_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_collections_name
  ON public.saved_collections (user_id, lower(name));

-- Only saved posts, and only in your own collections: unsaving a post takes
-- it out of them.
CREATE TABLE IF NOT EXISTS public.saved_collection_items (
    collection_id uuid NOT NULL,
    user_id uuid NOT NULL,
    fragment_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT saved_collection_items_pkey PRIMARY KEY (collection_id, fragment_id),
    CONSTRAINT saved_collection_items_collection_fkey
      FOREIGN KEY (collection_id, user_id) REFERENCES public.saved_collections(id, user_id) ON DELETE CASCADE,
    CONSTRAINT saved_collection_items_saved_fkey
      FOREIGN KEY (user_id, fragment_id) REFERENCES public.saved_fragments(user_id, fragment_id) ON DELETE CASCADE,
    -- (So the API can read the posts along with the items.)
    CONSTRAINT saved_collection_items_fragment_id_fkey
      FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_saved_collection_items_list
  ON public.saved_collection_items (collection_id, created_at DESC, fragment_id DESC);
CREATE INDEX IF NOT EXISTS idx_saved_collection_items_saved
  ON public.saved_collection_items (user_id, fragment_id);

ALTER TABLE public.saved_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_collection_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.saved_collections, public.saved_collection_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.saved_collections, public.saved_collection_items TO authenticated;
GRANT ALL ON TABLE public.saved_collections, public.saved_collection_items TO service_role;
DROP POLICY IF EXISTS "Read your own collections" ON public.saved_collections;
CREATE POLICY "Read your own collections" ON public.saved_collections FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Read your own collection items" ON public.saved_collection_items;
CREATE POLICY "Read your own collection items" ON public.saved_collection_items FOR SELECT USING (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 5. Story stats
-- ----------------------------------------------------------------------------
-- null unless the story is p_user_id's. A count under 5 (0 too) is null, so
-- a small number never leaves the database; so is the completion when either
-- of its halves is. The author isn't counted.
CREATE OR REPLACE FUNCTION public.story_stats(p_story_id uuid, p_user_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path = public
    AS $$
  WITH story AS (
    SELECT s.id FROM stories s WHERE s.id = p_story_id AND s.user_id = p_user_id
  ), chapters AS (
    SELECT f.id, f.title, row_number() OVER (ORDER BY f.chapter_position NULLS LAST, f.published_at, f.id) AS n
      FROM fragments f JOIN story ON f.story_id = story.id
     WHERE f.is_draft = false AND f.deleted_at IS NULL
  ), reads AS (
    SELECT r.user_id, r.fragment_id
      FROM story_chapter_reads r JOIN chapters c ON c.id = r.fragment_id
     WHERE r.user_id <> p_user_id
  ), per_reader AS (
    SELECT user_id, count(*) AS read FROM reads GROUP BY user_id
  ), totals AS (
    SELECT (SELECT count(*) FROM per_reader) AS readers,
           (SELECT count(*) FROM per_reader WHERE read = (SELECT count(*) FROM chapters)) AS finished,
           (SELECT count(*) FROM story_follows sf JOIN story ON sf.story_id = story.id
             WHERE sf.user_id <> p_user_id) AS followers
  )
  SELECT jsonb_build_object(
           'readers', CASE WHEN t.readers >= 5 THEN t.readers END,
           'followers', CASE WHEN t.followers >= 5 THEN t.followers END,
           'finished', CASE WHEN t.finished >= 5 THEN t.finished END,
           'completion', CASE WHEN t.finished >= 5 THEN round(100.0 * t.finished / t.readers)::integer END,
           'chapters', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', c.id, 'title', c.title, 'number', c.n,
                      'readers', CASE WHEN k.readers >= 5 THEN k.readers END) ORDER BY c.n)
               FROM chapters c
               CROSS JOIN LATERAL (SELECT count(*) AS readers FROM reads r WHERE r.fragment_id = c.id) k
           ), '[]'::jsonb))
    FROM totals t
   WHERE EXISTS (SELECT 1 FROM story);
$$;
REVOKE ALL ON FUNCTION public.story_stats(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.story_stats(uuid, uuid) TO service_role;

CREATE INDEX IF NOT EXISTS idx_story_chapter_reads_fragment
  ON public.story_chapter_reads USING btree (fragment_id);

-- ----------------------------------------------------------------------------
-- 6. Scheduled posts
-- ----------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'like', 'reaction', 'comment', 'reply', 'comment_reaction', 'follow',
    'repost', 'quote', 'message', 'mention',
    'community_invite', 'community_join_approved', 'community_join_rejected',
    'appeal_approved', 'appeal_rejected', 'age_warning', 'moderation_action',
    'scheduled_unpublished', 'scheduled_unpublished_community', 'scheduled_unpublished_sensitive',
    'scheduled_community_deleted'
  ));

-- Suspended (a suspension whose end has passed no longer counts, as
-- isCurrentlyRestricted() in packages/shared) or banned.
CREATE OR REPLACE FUNCTION public.account_is_restricted(p_status text, p_until timestamp with time zone)
    RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(p_status = 'banned' OR (p_status = 'suspended' AND (p_until IS NULL OR p_until > now())), false);
$$;
REVOKE ALL ON FUNCTION public.account_is_restricted(text, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_is_restricted(text, timestamp with time zone) TO service_role;

-- What the job should try to release now. Held writers' posts are left out,
-- so they never fill a run.
CREATE OR REPLACE FUNCTION public.due_scheduled_posts(p_limit integer)
    RETURNS TABLE (id uuid, user_id uuid, title text, content text, revision integer)
    LANGUAGE sql STABLE
    SET search_path = public
    AS $$
  SELECT f.id, f.user_id, f.title, f.content, f.revision
    FROM fragments f JOIN profiles p ON p.id = f.user_id
   WHERE f.scheduled_for <= now() AND f.deleted_at IS NULL
     AND NOT public.account_is_restricted(p.account_status, p.suspended_until)
   ORDER BY f.release_failures, f.scheduled_for
   LIMIT p_limit;
$$;
REVOKE ALL ON FUNCTION public.due_scheduled_posts(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.due_scheduled_posts(integer) TO service_role;

-- As in 033, with 'held': the writer is suspended or banned, nothing done.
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
  v_held boolean;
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

  -- (Locked, so a suspension waits for this or is seen by it.)
  SELECT public.account_is_restricted(p.account_status, p.suspended_until) INTO v_held
    FROM profiles p WHERE p.id = v_post.user_id FOR SHARE;
  IF v_held THEN
    RETURN 'held';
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

-- A deleted community's scheduled posts (and scheduled chapters of its
-- stories) go back to drafts, however it's deleted. Without this the posts
-- would lose their community and go up without it.
CREATE OR REPLACE FUNCTION public.unschedule_community_posts() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  WITH moved AS (
    UPDATE fragments SET scheduled_for = NULL
     WHERE scheduled_for IS NOT NULL
       AND (community_id = OLD.id OR story_id IN (SELECT s.id FROM stories s WHERE s.community_id = OLD.id))
    RETURNING id, user_id, deleted_at
  )
  INSERT INTO notifications (user_id, type, fragment_id)
  SELECT user_id, 'scheduled_community_deleted', id FROM moved WHERE deleted_at IS NULL;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.unschedule_community_posts() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_communities_unschedule_posts ON public.communities;
CREATE TRIGGER trg_communities_unschedule_posts
  BEFORE DELETE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.unschedule_community_posts();

-- Staff move everything someone has scheduled to their drafts. Returns how
-- many; the writer is told once, and it's in the audit log.
CREATE OR REPLACE FUNCTION public.unschedule_posts_of(
    p_actor_id uuid,
    p_target_id uuid,
    p_reason text DEFAULT NULL
) RETURNS integer
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_n integer;
BEGIN
  UPDATE fragments SET scheduled_for = NULL
   WHERE user_id = p_target_id AND scheduled_for IS NOT NULL AND deleted_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN
    INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
    VALUES (p_actor_id, 'posts.unschedule', 'user', p_target_id::text, p_reason, jsonb_build_object('count', v_n));
    INSERT INTO notifications (user_id, type) VALUES (p_target_id, 'moderation_action');
  END IF;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.unschedule_posts_of(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unschedule_posts_of(uuid, uuid, text) TO service_role;

COMMIT;
