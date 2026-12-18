-- ============================================================================
-- 034_write_lockdown
--
-- Phase F, prompt 36 (F.36). Run AFTER the F.36 site is deployed: the site
-- before it still writes some of this as the signed-in person. Runs after
-- 033. App builds older than F.36 also wrote four things themselves (read
-- marks on conversations and notifications, settings, and removing this
-- device's push tokens on "sign out everywhere else"); those stop working
-- in them until they're updated.
--
--   1. Nobody signed in (or not) can write to any table or view directly.
--      Every write goes through the server, which checks the session, the
--      account (suspended, banned) and a rate limit, then writes with the
--      service role. 006, 029, 031 and 032 had closed most of them; these
--      were still open:
--        follows, blocked_users, muted_users, muted_conversations,
--        muted_words, saved_fragments, series_follows, story_follows,
--        message_reactions, conversations, conversation_participants,
--        notifications, profiles, profile_private, profile_photos,
--        push_tokens, communities, community_members,
--        community_join_requests, community_bans, fragments,
--        fragments_tags, tags, fragment_comments, comment_edit_history,
--        fragment_reaction_types, flag_appeals, report_appeals,
--        age_verification_warnings, subscription_packages (and the view
--        tag_count_discrepancies)
--      New tables start closed too.
--   2. A post that's up is never dated ahead, whoever writes it (033 turned
--      that into a scheduled post for the site before F.36).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Writes: the server only
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  r record;
BEGIN
  -- (A table-level REVOKE takes column grants with it.)
  FOR r IN SELECT c.oid::regclass AS rel FROM pg_class c
            WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %s FROM PUBLIC, anon, authenticated', r.rel);
  END LOOP;

  -- The policies that allowed it. (The service role isn't subject to them.)
  FOR r IN SELECT policyname, tablename FROM pg_policies
            WHERE schemaname = 'public' AND cmd IN ('INSERT', 'UPDATE', 'DELETE')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;

-- Three allowed reading and writing together: reading stays.
DROP POLICY IF EXISTS "Mods manage age warnings" ON public.age_verification_warnings; -- "Mods read all age warnings" stays

DROP POLICY IF EXISTS "Mods can manage community bans" ON public.community_bans;
DROP POLICY IF EXISTS "Mods can read community bans" ON public.community_bans;
CREATE POLICY "Mods can read community bans"
  ON public.community_bans FOR SELECT
  USING (public.community_role(community_id) IN ('admin', 'moderator'));

DROP POLICY IF EXISTS "Users can manage own push tokens" ON public.push_tokens;
DROP POLICY IF EXISTS "Users can read own push tokens" ON public.push_tokens;
CREATE POLICY "Users can read own push tokens"
  ON public.push_tokens FOR SELECT
  USING (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Published means published
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fragment_schedule_state() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NOT COALESCE(NEW.is_draft, false) THEN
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

COMMIT;
