-- ============================================================================
-- 030_mutuals_only_profile_extras
--
-- Phase F, prompt 34 (F.34): "Make my profile private" becomes "Photos and
-- reactions for mutuals only".
--
--   With the setting on, only people the user follows back (mutuals: each
--   follows the other) see their profile photos and Reacted tab. Everyone
--   else sees neither, followers they don't follow back included. Until
--   now any follower saw both.
--
--   The setting keeps its key, profile_private.settings.make_profile_private,
--   so everyone's on/off choice carries over unchanged: no data changes.
--   Only profile_visible_to_viewer() (migration 024) changes, which the
--   profile_photos read policy and profile_reacted_posts() use. Everything
--   else about it is as before: the owner always sees their own; blocks
--   either way and suspended or banned accounts show nothing; with the
--   setting off, anyone signed in sees both (Reacted still also needs
--   show_reacted_posts).
--
-- Checked from a mutual, a follower and a stranger in
-- supabase/tests/profile_privacy.test.sql (and supabase/tests/030_*.test.sql).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.profile_visible_to_viewer(p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT p_user_id IS NOT NULL AND (
    p_user_id = auth.uid()
    OR (
      EXISTS (
        SELECT 1 FROM profiles p
         WHERE p.id = p_user_id
           AND COALESCE(p.account_status, 'active') = 'active'
      )
      AND NOT EXISTS (
        SELECT 1 FROM blocked_users b
         WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_user_id)
            OR (b.blocker_id = p_user_id AND b.blocked_id = auth.uid())
      )
      AND (
        NOT COALESCE((
          SELECT pp.settings -> 'make_profile_private' = 'true'::jsonb
            FROM profile_private pp
           WHERE pp.user_id = p_user_id
        ), false)
        -- Mutuals only: the viewer follows them and they follow the viewer back.
        OR (
          EXISTS (
            SELECT 1 FROM follows f
             WHERE f.follower_id = auth.uid() AND f.following_id = p_user_id
          )
          AND EXISTS (
            SELECT 1 FROM follows f
             WHERE f.follower_id = p_user_id AND f.following_id = auth.uid()
          )
        )
      )
    )
  );
$$;

COMMENT ON FUNCTION public.profile_visible_to_viewer(uuid) IS
  'Can the caller see this profile''s photos and Reacted tab? With settings.make_profile_private on ("Photos and reactions for mutuals only", F.34), only mutuals can. Never across a block, or for a suspended or banned account.';

REVOKE ALL ON FUNCTION public.profile_visible_to_viewer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.profile_visible_to_viewer(uuid) TO anon, authenticated, service_role;

COMMIT;
