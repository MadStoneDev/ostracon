-- ============================================================================
-- 026_saved_posts
--
-- Phase F, prompt 27 (F.27): Saved in the app (GET /api/me/saved, the
-- app's Saved screen). Runs after 025.
--
--   * Saving a post needs the post to be one you can see. The insert policy
--     on saved_fragments used to check only that the row is yours, so any
--     post id could be saved (someone else's drafts, followers-only posts
--     you can't read). The check reads fragments as the caller, so the
--     posts' own row-level security decides (visibility, drafts, NSFW and
--     the apps' APP_NSFW). Rows saved before this stay; the Saved list
--     leaves out posts you can no longer see, and you can still unsave them.
--   * Signed-out visitors (anon) can't touch saved_fragments at all (they
--     never could, through RLS; now the grant says so too).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS "Users can insert own saved fragments" ON public.saved_fragments;
CREATE POLICY "Users can insert own saved fragments"
  ON public.saved_fragments FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.fragments f WHERE f.id = fragment_id)
  );

REVOKE ALL ON TABLE public.saved_fragments FROM anon;
-- Saves are added and removed, never edited.
REVOKE UPDATE ON TABLE public.saved_fragments FROM authenticated;

COMMIT;
