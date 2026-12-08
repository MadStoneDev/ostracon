-- ============================================================================
-- 015_app_nsfw
--
-- Phase F (F.10), WEB-CHANGES #14: NSFW in the native apps, set by the web
-- server's APP_NSFW ("follow_web", the default, or "off"). The apps read
-- posts, stories, communities and notifications straight from Supabase, so
-- "off" has to hold in row-level security too, not only in the API.
--
--   1. app_sessions: Supabase auth sessions (the access token's session_id)
--      that belong to the native apps. The web server records one when an
--      app signs in through POST /api/auth/otp and whenever the app reports
--      its device (POST /api/account/device: after each sign-in, switch and
--      launch). The session id survives token refreshes. Service role only.
--   2. app_settings: the server's APP_NSFW, mirrored (key 'app_nsfw') each
--      time it records an app session and by the push-flush cron, so the
--      database follows a change within about a minute. Service role only.
--   3. app_hides_nsfw(): true for an app session while app_nsfw is 'off'.
--      viewer_shows_nsfw() (007), which the fragments and stories policies
--      use, is false then, whatever the account's opt-in.
--   4. Communities: NSFW communities are hidden from app sessions while
--      'off' (everyone else can still read every community, as before).
--   5. Notifications about an NSFW post are hidden from app sessions while
--      'off'.
--
-- Authors still see their own NSFW posts and stories (the policies' first
-- branch), so they can edit or delete them. Web sessions are unaffected.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- 1. App sessions
CREATE TABLE IF NOT EXISTS public.app_sessions (
  session_id    uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  platform      text,
  first_seen_at timestamp with time zone NOT NULL DEFAULT now(),
  last_seen_at  timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.app_sessions DROP CONSTRAINT IF EXISTS app_sessions_platform_check;
ALTER TABLE public.app_sessions
  ADD CONSTRAINT app_sessions_platform_check CHECK (platform IS NULL OR platform IN ('ios', 'android', 'app'));
CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON public.app_sessions (user_id);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_sessions FROM anon, authenticated;
GRANT ALL ON TABLE public.app_sessions TO service_role;

-- 2. Settings mirrored from the server
CREATE TABLE IF NOT EXISTS public.app_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_settings FROM anon, authenticated;
GRANT ALL ON TABLE public.app_settings TO service_role;

INSERT INTO public.app_settings (key, value) VALUES ('app_nsfw', 'follow_web')
  ON CONFLICT (key) DO NOTHING;

-- 3. The check
CREATE OR REPLACE FUNCTION public.app_hides_nsfw() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  -- The access token's session_id (what auth.jwt() reads).
  WITH claim AS (
    SELECT NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id' AS sid
  )
  SELECT COALESCE((SELECT value = 'off' FROM app_settings WHERE key = 'app_nsfw'), false)
     AND EXISTS (
       SELECT 1 FROM claim, app_sessions s
        -- CASE: never cast a malformed claim (the planner may reorder an AND).
        WHERE s.session_id = CASE
                WHEN claim.sid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN claim.sid::uuid
              END
     );
$$;
REVOKE ALL ON FUNCTION public.app_hides_nsfw() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_hides_nsfw() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.viewer_shows_nsfw() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE(
    (SELECT show_nsfw FROM profile_private WHERE user_id = auth.uid()),
    false)
    AND NOT public.app_hides_nsfw();
$$;
REVOKE ALL ON FUNCTION public.viewer_shows_nsfw() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.viewer_shows_nsfw() TO anon, authenticated, service_role;

-- 4. Communities
DROP POLICY IF EXISTS "Anyone can read communities" ON public.communities;
CREATE POLICY "Anyone can read communities"
  ON public.communities FOR SELECT
  USING (COALESCE(is_nsfw, false) = false OR NOT (SELECT public.app_hides_nsfw()));

-- 5. Notifications. The post is looked up past RLS (the fragments policy
-- already hides it from the app session, so a plain EXISTS would miss it).
CREATE OR REPLACE FUNCTION public.fragment_is_nsfw(p_fragment_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE((SELECT is_nsfw FROM fragments WHERE id = p_fragment_id), false);
$$;
REVOKE ALL ON FUNCTION public.fragment_is_nsfw(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fragment_is_nsfw(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
CREATE POLICY "Users can read own notifications"
  ON public.notifications FOR SELECT
  USING (
    auth.uid() = user_id
    AND (
      fragment_id IS NULL
      OR NOT (SELECT public.app_hides_nsfw())
      OR NOT public.fragment_is_nsfw(fragment_id)
    )
  );

COMMIT;
