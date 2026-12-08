-- ============================================================================
-- 007_posting
--
-- Phase D, prompt 1: posting features and warning details.
--
--   1. Anonymous posts. An "Anonymous" placeholder account owns every live
--      anonymous post (fragments.user_id), so every read (feeds, search,
--      profiles, Realtime, the native apps) shows "Anonymous" and nothing a
--      user can read names the author. The real author is kept in
--      fragment_authors: readable only by the author themselves (and the
--      service role, i.e. /admin). A trigger swaps user_id when a post is
--      published anonymously, and swaps it back when it stops being
--      anonymous or goes back to a draft. Drafts keep the real author.
--      Anonymous posts can't be part of a story (series) and are public or
--      ghost only (followers/mutuals would need the author).
--   2. Content warnings: fragments.content_warning, 1-60 characters.
--   3. NSFW opt-in: profile_private.show_nsfw. Only the server (service role)
--      can change it, so the toggle lives in web settings only. The fragments
--      read policy hides NSFW posts from anyone who hasn't opted in (authors
--      still see their own; staff see everything they moderate). Existing
--      settings.allow_sensitive_content = true is carried over.
--   4. Warnings: the rule that was broken (site or community rule) and the
--      moderator's optional note, both shown to the warned user.
--   5. create_notification(): notifications about an anonymous post reach
--      its real author, and a mention from an anonymous post comes from
--      "Anonymous".
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Anonymous placeholder account
-- ----------------------------------------------------------------------------

-- Fixed id, also in src/lib/anonymous.ts. No email, no password: nobody can
-- sign in as it.
DO $$
DECLARE
  v_id constant uuid := '00000000-0000-4000-a000-00000000a404';
  v_name text := 'Anonymous';
  c text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_id) THEN
    INSERT INTO auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_id, 'authenticated', 'authenticated',
            '{"provider": "none", "providers": []}'::jsonb,
            '{"placeholder": "anonymous posts"}'::jsonb, now(), now());
  END IF;

  -- GoTrue can't read NULL in its token columns; blank them where they exist.
  FOREACH c IN ARRAY ARRAY[
    'confirmation_token', 'recovery_token', 'email_change_token_new',
    'email_change_token_current', 'email_change', 'phone_change',
    'phone_change_token', 'reauthentication_token'
  ] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = c) THEN
      EXECUTE format('UPDATE auth.users SET %I = '''' WHERE id = %L AND %I IS NULL', c, v_id, c);
    END IF;
  END LOOP;
  -- Banned for good where GoTrue has the column (belt and braces).
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'banned_until') THEN
    EXECUTE format('UPDATE auth.users SET banned_until = ''9999-12-31''::timestamptz WHERE id = %L', v_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_id) THEN
    -- Someone may already be called "Anonymous" (usernames are case-sensitive
    -- here); the app shows "Anonymous" for these posts either way.
    IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = 'anonymous') THEN
      v_name := 'anonymous_' || substr(md5(random()::text), 1, 8);
    END IF;
    INSERT INTO public.profiles (id, username, bio) VALUES (v_id, v_name, NULL);
  END IF;
END $$;

-- True for the placeholder id (used by policies and constraints).
CREATE OR REPLACE FUNCTION public.anonymous_user_id() RETURNS uuid
    LANGUAGE sql
    IMMUTABLE
    AS $$ SELECT '00000000-0000-4000-a000-00000000a404'::uuid $$;

GRANT EXECUTE ON FUNCTION public.anonymous_user_id() TO anon, authenticated, service_role;

-- Nobody follows, messages, or adds the placeholder to a conversation.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'follows_not_anonymous') THEN
    ALTER TABLE public.follows
      ADD CONSTRAINT follows_not_anonymous
      CHECK (following_id <> '00000000-0000-4000-a000-00000000a404'::uuid
         AND follower_id <> '00000000-0000-4000-a000-00000000a404'::uuid) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'conversation_participants_not_anonymous') THEN
    ALTER TABLE public.conversation_participants
      ADD CONSTRAINT conversation_participants_not_anonymous
      CHECK (user_id <> '00000000-0000-4000-a000-00000000a404'::uuid) NOT VALID;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Post columns: anonymous, content warning
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragments
  ADD COLUMN IF NOT EXISTS is_anonymous boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS content_warning text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_content_warning_length') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_content_warning_length
      CHECK (content_warning IS NULL
             OR (char_length(content_warning) BETWEEN 1 AND 60
                 AND content_warning = btrim(content_warning)));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragments_anonymous_rules') THEN
    ALTER TABLE public.fragments
      ADD CONSTRAINT fragments_anonymous_rules
      CHECK (NOT is_anonymous
             OR (series_slug IS NULL AND visibility = ANY (ARRAY['public'::text, 'ghost'::text])));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. fragment_authors: the real author of each live anonymous post
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.fragment_authors (
    fragment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fragment_authors_pkey PRIMARY KEY (fragment_id),
    -- Deferred: the BEFORE INSERT trigger on fragments writes this row before
    -- the post row exists.
    CONSTRAINT fragment_authors_fragment_id_fkey
      FOREIGN KEY (fragment_id) REFERENCES public.fragments(id)
      ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fragment_authors_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fragment_authors_user
  ON public.fragment_authors USING btree (user_id);

ALTER TABLE public.fragment_authors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fragment_authors FROM PUBLIC, anon, authenticated;
-- Authors see their own rows (so the app can show "yours"); staff read it
-- with the service role in /admin only. anon needs SELECT only because the
-- fragments read policy looks here (the policy below returns nothing).
GRANT SELECT ON TABLE public.fragment_authors TO anon, authenticated;
GRANT ALL ON TABLE public.fragment_authors TO service_role;

DROP POLICY IF EXISTS "Authors read their own anonymous posts" ON public.fragment_authors;
CREATE POLICY "Authors read their own anonymous posts"
  ON public.fragment_authors FOR SELECT
  USING (user_id = auth.uid());

-- Publish anonymously: move the author to fragment_authors and the post to
-- the placeholder. Stop being anonymous (or back to a draft): move it back.
CREATE OR REPLACE FUNCTION public.apply_fragment_anonymity() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_anon constant uuid := public.anonymous_user_id();
  v_owner uuid;
BEGIN
  IF NEW.is_anonymous AND NOT COALESCE(NEW.is_draft, false) THEN
    IF NEW.user_id IS DISTINCT FROM v_anon THEN
      INSERT INTO fragment_authors (fragment_id, user_id)
      VALUES (NEW.id, NEW.user_id)
      ON CONFLICT (fragment_id) DO UPDATE SET user_id = EXCLUDED.user_id;
      NEW.user_id := v_anon;
    ELSIF NOT EXISTS (SELECT 1 FROM fragment_authors WHERE fragment_id = NEW.id) THEN
      RAISE EXCEPTION 'Anonymous post % has no recorded author', NEW.id
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.user_id = v_anon THEN
    SELECT user_id INTO v_owner FROM fragment_authors WHERE fragment_id = NEW.id;
    IF v_owner IS NULL THEN
      RAISE EXCEPTION 'Anonymous post % has no recorded author', NEW.id
        USING ERRCODE = '23514';
    END IF;
    NEW.user_id := v_owner;
    DELETE FROM fragment_authors WHERE fragment_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_fragment_anonymity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_fragment_anonymity ON public.fragments;
CREATE TRIGGER trg_fragment_anonymity
  BEFORE INSERT OR UPDATE ON public.fragments
  FOR EACH ROW EXECUTE FUNCTION public.apply_fragment_anonymity();

-- Deleting an account deletes its anonymous posts too (they aren't linked to
-- the profile through fragments.user_id).
CREATE OR REPLACE FUNCTION public.delete_anonymous_posts_of_profile() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  DELETE FROM fragments
   WHERE id IN (SELECT fragment_id FROM fragment_authors WHERE user_id = OLD.id);
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_anonymous_posts_of_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_delete_anonymous_posts ON public.profiles;
CREATE TRIGGER trg_profiles_delete_anonymous_posts
  BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.delete_anonymous_posts_of_profile();

-- ----------------------------------------------------------------------------
-- 4. NSFW opt-in (server-only)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profile_private
  ADD COLUMN IF NOT EXISTS show_nsfw boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS show_nsfw_changed_at timestamp with time zone;

-- Carry over the old client-side setting once, then drop the key so a second
-- run changes nothing.
UPDATE public.profile_private
   SET show_nsfw = true,
       show_nsfw_changed_at = COALESCE(show_nsfw_changed_at, now())
 WHERE settings ->> 'allow_sensitive_content' = 'true'
   AND date_of_birth IS NOT NULL
   AND NOT show_nsfw;
UPDATE public.profile_private
   SET settings = settings - 'allow_sensitive_content'
 WHERE settings ? 'allow_sensitive_content';

-- As in the baseline, plus: users can't set show_nsfw themselves (the web
-- settings page changes it through the server).
CREATE OR REPLACE FUNCTION public.guard_profile_private() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  NEW.updated_at := now();

  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF (TG_OP = 'INSERT' AND NEW.stripe_customer_id IS NOT NULL)
     OR (TG_OP = 'UPDATE'
         AND NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id) THEN
    RAISE EXCEPTION 'Not allowed to set stripe_customer_id'
      USING ERRCODE = '42501';
  END IF;

  IF (TG_OP = 'INSERT' AND (NEW.show_nsfw OR NEW.show_nsfw_changed_at IS NOT NULL))
     OR (TG_OP = 'UPDATE'
         AND (NEW.show_nsfw IS DISTINCT FROM OLD.show_nsfw
              OR NEW.show_nsfw_changed_at IS DISTINCT FROM OLD.show_nsfw_changed_at)) THEN
    RAISE EXCEPTION 'The NSFW setting can only be changed in web settings'
      USING ERRCODE = '42501';
  END IF;

  IF public.is_site_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.date_of_birth IS NOT NULL
     AND NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth THEN
    RAISE EXCEPTION 'Date of birth cannot be changed once set'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.date_of_birth IS NOT NULL
     AND NEW.date_of_birth > (current_date - interval '21 years')::date THEN
    RAISE EXCEPTION 'You must be at least 21 years old to use Ostracon'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

-- Has the signed-in viewer opted in to NSFW posts?
CREATE OR REPLACE FUNCTION public.viewer_shows_nsfw() RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE(
    (SELECT show_nsfw FROM profile_private WHERE user_id = auth.uid()),
    false);
$$;

REVOKE ALL ON FUNCTION public.viewer_shows_nsfw() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.viewer_shows_nsfw() TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Policies: anonymous authors own their posts; NSFW needs the opt-in
-- ----------------------------------------------------------------------------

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
      AND (published_at IS NULL OR published_at <= now())
      AND (COALESCE(is_nsfw, false) = false OR (SELECT public.viewer_shows_nsfw()))
      AND (
        visibility IN ('public', 'ghost')
        OR (
          visibility = 'followers'
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id
          )
        )
        OR (
          visibility = 'mutuals'
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id
          )
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = fragments.user_id AND f.following_id = auth.uid()
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own fragments" ON public.fragments;
CREATE POLICY "Users can delete own fragments"
  ON public.fragments FOR DELETE
  USING (
    auth.uid() = user_id
    OR id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can insert tags for own fragments" ON public.fragments_tags;
CREATE POLICY "Users can insert tags for own fragments"
  ON public.fragments_tags FOR INSERT
  WITH CHECK (
    EXISTS (SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid())
    OR fragment_id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can delete tags for own fragments" ON public.fragments_tags;
CREATE POLICY "Users can delete tags for own fragments"
  ON public.fragments_tags FOR DELETE
  USING (
    EXISTS (SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid())
    OR fragment_id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Authors can read resolutions of their fragments" ON public.fragment_flag_resolutions;
CREATE POLICY "Authors can read resolutions of their fragments"
  ON public.fragment_flag_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM fragments f
      WHERE f.id = fragment_flag_resolutions.fragment_id AND f.user_id = auth.uid()
    )
    OR fragment_id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Users can create own appeals" ON public.flag_appeals;
CREATE POLICY "Users can create own appeals"
  ON public.flag_appeals FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM fragment_flag_resolutions r
      JOIN fragments f ON f.id = r.fragment_id
      WHERE r.id = flag_appeals.resolution_id
        AND (f.user_id = auth.uid()
             OR f.id IN (SELECT fa.fragment_id FROM fragment_authors fa WHERE fa.user_id = auth.uid()))
    )
  );

-- ----------------------------------------------------------------------------
-- 6. Warnings: the rule broken and the moderator's note
-- ----------------------------------------------------------------------------

ALTER TABLE public.user_warnings
  ADD COLUMN IF NOT EXISTS rule text,
  ADD COLUMN IF NOT EXISTS rule_source text,
  ADD COLUMN IF NOT EXISTS community_id uuid,
  ADD COLUMN IF NOT EXISTS note text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_warnings_rule_length_check') THEN
    ALTER TABLE public.user_warnings
      ADD CONSTRAINT user_warnings_rule_length_check
      CHECK (rule IS NULL OR char_length(rule) BETWEEN 1 AND 300);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_warnings_rule_source_check') THEN
    ALTER TABLE public.user_warnings
      ADD CONSTRAINT user_warnings_rule_source_check
      CHECK (rule_source IS NULL OR rule_source = ANY (ARRAY['site'::text, 'community'::text]));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_warnings_note_length_check') THEN
    ALTER TABLE public.user_warnings
      ADD CONSTRAINT user_warnings_note_length_check
      CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_warnings_community_id_fkey') THEN
    ALTER TABLE public.user_warnings
      ADD CONSTRAINT user_warnings_community_id_fkey
      FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 7. create_notification(): anonymous posts
-- ----------------------------------------------------------------------------

-- As in 003, plus: a notification addressed to the Anonymous placeholder about
-- a post goes to the post's real author (only when the caller addressed the
-- placeholder, so the function can't be used to test who wrote a post), and a
-- mention from an anonymous post comes from the placeholder.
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
  v_ok boolean := false;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_id = v_anon THEN
    IF p_fragment_id IS NULL OR p_type NOT IN ('like', 'reaction', 'repost', 'comment') THEN
      RETURN NULL;
    END IF;
    SELECT fa.user_id INTO p_user_id
      FROM fragment_authors fa
      JOIN fragments f ON f.id = fa.fragment_id
     WHERE fa.fragment_id = p_fragment_id AND f.user_id = v_anon;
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
    WHEN 'like', 'reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
        WHERE r.fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND (f.user_id = p_user_id OR v_to_anon_author)
      );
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
          AND c.user_id = v_actor
          AND c.fragment_id = p_fragment_id
          AND (f.user_id = p_user_id OR parent.user_id = p_user_id OR v_to_anon_author)
      );
    WHEN 'comment_reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM comment_reactions r
        JOIN fragment_comments c ON c.id = r.comment_id
        WHERE r.comment_id = p_comment_id
          AND r.user_id = v_actor
          AND c.user_id = p_user_id
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
      );
    WHEN 'mention' THEN
      v_ok := EXISTS (SELECT 1 FROM fragments WHERE id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_authors
                       WHERE fragment_id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_comments WHERE id = p_comment_id AND user_id = v_actor);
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

  INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id, conversation_id)
  VALUES (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;

COMMIT;
