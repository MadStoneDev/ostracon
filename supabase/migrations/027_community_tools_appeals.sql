-- ============================================================================
-- 027_community_tools_appeals
--
-- Phase F, prompt 28 (F.28): starting and running communities in the app,
-- and appeals from the app. Runs after 026.
--
--   * Community images go through the server. A community's avatar and
--     banner must be an image its admin uploaded through POST /api/upload
--     (checked by the image check before it's stored); POST and PATCH
--     /api/communities check that and write them with the service role.
--     Signed-in clients writing communities directly (admins can, under
--     RLS) can no longer set or change avatar_url or cover_url.
--   * Appeals go through the server (POST /api/appeals/:type/:id, and the
--     website's appeal form, which runs the same code). Clients can no
--     longer insert into flag_appeals or report_appeals; staff still review
--     appeals as before.
--   * One appeal per person and decision, and a reason of 20 to 1,000
--     characters, now hold in the database too (the server already checked
--     both). Appeals made before this are left as they are (the length
--     check is NOT VALID: it applies to new rows only).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Community avatar and banner: only the server sets them
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.community_images_through_server()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Signed-in and signed-out clients; the service role and migrations pass.
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.avatar_url IS NOT NULL OR NEW.cover_url IS NOT NULL THEN
        RAISE EXCEPTION 'Community images are set through the server'
          USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.avatar_url IS DISTINCT FROM OLD.avatar_url
       OR NEW.cover_url IS DISTINCT FROM OLD.cover_url THEN
      RAISE EXCEPTION 'Community images are set through the server'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_images_through_server ON public.communities;
CREATE TRIGGER community_images_through_server
  BEFORE INSERT OR UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.community_images_through_server();

-- ----------------------------------------------------------------------------
-- 2. Appeals: written by the server only
-- ----------------------------------------------------------------------------

REVOKE INSERT ON TABLE public.flag_appeals FROM PUBLIC, anon, authenticated;
REVOKE INSERT ON TABLE public.report_appeals FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.flag_appeals TO service_role;
GRANT ALL ON TABLE public.report_appeals TO service_role;

DROP POLICY IF EXISTS "Users can create own appeals" ON public.flag_appeals;
DROP POLICY IF EXISTS "Users can create own report appeals" ON public.report_appeals;

-- One appeal per person and decision.
CREATE OR REPLACE FUNCTION public.one_appeal_per_decision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.flag_appeals a
    WHERE TG_TABLE_NAME = 'flag_appeals'
      AND a.resolution_id = NEW.resolution_id AND a.user_id = NEW.user_id
  ) OR EXISTS (
    SELECT 1 FROM public.report_appeals a
    WHERE TG_TABLE_NAME = 'report_appeals'
      AND a.resolution_id = NEW.resolution_id AND a.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Already appealed' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS one_appeal_per_decision ON public.flag_appeals;
CREATE TRIGGER one_appeal_per_decision
  BEFORE INSERT ON public.flag_appeals
  FOR EACH ROW EXECUTE FUNCTION public.one_appeal_per_decision();

DROP TRIGGER IF EXISTS one_appeal_per_decision ON public.report_appeals;
CREATE TRIGGER one_appeal_per_decision
  BEFORE INSERT ON public.report_appeals
  FOR EACH ROW EXECUTE FUNCTION public.one_appeal_per_decision();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'flag_appeals_reason_length') THEN
    ALTER TABLE public.flag_appeals
      ADD CONSTRAINT flag_appeals_reason_length
      CHECK (char_length(btrim(reason)) BETWEEN 20 AND 1000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'report_appeals_reason_length') THEN
    ALTER TABLE public.report_appeals
      ADD CONSTRAINT report_appeals_reason_length
      CHECK (char_length(btrim(reason)) BETWEEN 20 AND 1000) NOT VALID;
  END IF;
END $$;

COMMIT;
