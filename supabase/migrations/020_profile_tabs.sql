-- ============================================================================
-- 020_profile_tabs
--
-- Phase F, prompt 19 (F.19): profiles on the web and in the app.
--
--   1. Bios: at most 500 characters in the table too (the API's limit,
--      packages/shared/src/bio.ts), so a write that skips the API can't
--      store more. NOT VALID: rows already there are left alone; every new
--      write is checked.
--   2. Drafts tab: your drafts (posts and story chapters, fragments with
--      is_draft), most recently changed first. An index for the list.
--      Row-level security already limits drafts to their author (007:
--      staff see published posts only).
--   3. Reacted tab: my_reacted_posts(before_at, before_id, limit), the
--      posts the caller reacted to, newest reaction first (a changed
--      reaction counts as new: set_fragment_reaction stamps created_at),
--      keyset-paged on (reacted_at, fragment_id). Runs as the caller, so
--      only posts they can still see come back, never drafts or deleted
--      posts, and only their own reactions.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Bio length
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'profiles_bio_length'
       AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_bio_length
      CHECK (bio IS NULL OR char_length(bio) <= 500) NOT VALID;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Drafts
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_fragments_user_drafts
  ON public.fragments USING btree (user_id, (COALESCE(updated_at, created_at)) DESC, id DESC)
  WHERE (is_draft = true AND deleted_at IS NULL);

-- ----------------------------------------------------------------------------
-- 3. Reacted
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.my_reacted_posts(
  p_before_at timestamp with time zone DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (fragment_id uuid, reaction_key text, reacted_at timestamp with time zone)
    LANGUAGE sql
    STABLE
    SECURITY INVOKER
    SET search_path = public
    AS $$
  SELECT r.fragment_id,
         r.reaction_key,
         COALESCE(r.created_at, '-infinity'::timestamptz) AS reacted_at
    FROM fragment_reactions r
    JOIN fragments f ON f.id = r.fragment_id
   WHERE auth.uid() IS NOT NULL
     AND r.user_id = auth.uid()
     AND f.is_draft = false
     AND f.deleted_at IS NULL
     AND (
       p_before_at IS NULL
       OR (COALESCE(r.created_at, '-infinity'::timestamptz), r.fragment_id)
          < (p_before_at, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
     )
   ORDER BY COALESCE(r.created_at, '-infinity'::timestamptz) DESC, r.fragment_id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.my_reacted_posts(timestamp with time zone, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_reacted_posts(timestamp with time zone, uuid, integer) TO authenticated, service_role;

COMMIT;
