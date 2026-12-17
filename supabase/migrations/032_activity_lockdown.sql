-- ============================================================================
-- 032_activity_lockdown
--
-- Phase F, prompt 35 (F.35). Run AFTER the F.35 site is deployed: the site
-- before it reads and writes the way this closes. Runs after 031.
--
--   1. fragment_reactions: no direct access for anon or authenticated.
--      Reactions are read through the functions in 031, which check the
--      viewer can see the post (and, for someone's Reacted tab, their
--      privacy settings: profile_reacted_posts(), 020 and 030).
--   2. Other activity that anyone could read, signed in or not:
--        * comment_reactions: your own likes only (counts:
--          comment_like_summaries()).
--        * follows: rows you're in (others: follow_counts(), follow_people()).
--        * community_members: your own rows, a community's admins and
--          moderators, and every member for the people who run it (someone's
--          communities: profile_community_roles()).
--        * fragment_comments: only on posts you can see.
--        * comment_edit_history: site staff (no screen reads it).
--      Checked and already scoped: message_reactions, reposts,
--      saved_fragments, story_follows, series_follows, story_chapter_reads,
--      story_progress, notifications, blocked_users, muted_users.
--   3. Functions that write can't be called by clients any more: the server
--      calls <name>_as() (031) after checking the account and rate limit.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Reactions
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read reactions" ON public.fragment_reactions;
DROP POLICY IF EXISTS "Users can insert own reactions" ON public.fragment_reactions;
DROP POLICY IF EXISTS "Users can update own reactions" ON public.fragment_reactions;
DROP POLICY IF EXISTS "Users can delete own reactions" ON public.fragment_reactions;
REVOKE ALL ON TABLE public.fragment_reactions FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Other activity
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can read comment reactions" ON public.comment_reactions;
DROP POLICY IF EXISTS "Read your own comment likes" ON public.comment_reactions;
CREATE POLICY "Read your own comment likes"
  ON public.comment_reactions FOR SELECT TO authenticated
  USING (user_id = auth.uid());
REVOKE ALL ON TABLE public.comment_reactions FROM PUBLIC, anon;

-- anon keeps the grant (the fragments policy names this table, so reading
-- public posts signed out needs it) but matches no rows.
DROP POLICY IF EXISTS "Anyone can read follows" ON public.follows;
DROP POLICY IF EXISTS "Read follows you are part of" ON public.follows;
CREATE POLICY "Read follows you are part of"
  ON public.follows FOR SELECT
  USING (follower_id = auth.uid() OR following_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can read community members" ON public.community_members;
DROP POLICY IF EXISTS "Read your memberships and who runs a community" ON public.community_members;
CREATE POLICY "Read your memberships and who runs a community"
  ON public.community_members FOR SELECT
  USING (
    user_id = auth.uid()
    OR (auth.uid() IS NOT NULL
        AND role IN ('admin', 'moderator')
        AND EXISTS (SELECT 1 FROM communities c WHERE c.id = community_members.community_id))
    OR public.community_role(community_id) IN ('admin', 'moderator')
    OR public.is_community_creator(community_id)
    OR (SELECT public.is_site_staff())
  );

DROP POLICY IF EXISTS "Anyone can read non-deleted comments" ON public.fragment_comments;
DROP POLICY IF EXISTS "Read comments on posts you can see" ON public.fragment_comments;
CREATE POLICY "Read comments on posts you can see"
  ON public.fragment_comments FOR SELECT
  USING (
    user_id = auth.uid()
    OR id IN (SELECT ca.comment_id FROM comment_authors ca WHERE ca.user_id = auth.uid())
    OR (SELECT public.is_site_staff())
    -- The fragments policy decides.
    OR (deleted_at IS NULL AND EXISTS (SELECT 1 FROM fragments f WHERE f.id = fragment_comments.fragment_id))
  );

DROP POLICY IF EXISTS "Anyone can read comment edit history" ON public.comment_edit_history;
DROP POLICY IF EXISTS "Staff read comment edit history" ON public.comment_edit_history;
CREATE POLICY "Staff read comment edit history"
  ON public.comment_edit_history FOR SELECT TO authenticated
  USING ((SELECT public.is_site_staff()));
REVOKE ALL ON TABLE public.comment_edit_history FROM PUBLIC, anon;

-- ----------------------------------------------------------------------------
-- 3. Write functions: the server only
-- ----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.set_fragment_reaction(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_message(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_terms(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_blocked_dms(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reorder_profile_photos(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_group(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.invite_to_group(uuid, uuid) FROM PUBLIC, anon, authenticated;

COMMIT;
