-- ============================================================================
-- 006_admin_lockdown
--
-- Phase C.4 (prompt 4): write lockdown and the admin dashboard.
--
--   1. Moderation and report tables: no direct writes from users (anon or
--      authenticated, staff included). Only the service role and security
--      definer functions write there. Users report through the app's server
--      endpoints (which use the service role) or report_message().
--   2. Posts, comments and messages: no direct INSERT or UPDATE from users.
--      Every write goes through the server endpoints (server actions and the
--      JSON API in docs/api.md), which run sanitising, the self-harm check,
--      moderation and rate limits, then write with the service role. Owners
--      can still DELETE their own posts and comments directly.
--   3. fragment_flags and user_reports get a status, so resolving keeps the
--      report (for history and time-to-resolve) instead of deleting it.
--   4. Timed suspensions: profiles.suspended_until, set_account_status(p_until),
--      lift_expired_suspensions().
--   5. user_warnings: warnings issued by staff.
--   6. user_activity_days + touch_activity(): daily active users.
--   7. staff_alerts: one email per top-priority item (dedupe).
--   8. moderation_report_items (view) and admin_headline_stats().
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Moderation and report tables: service role / security definer only
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Anyone can report images" ON public.images_moderation;
DROP POLICY IF EXISTS "Anyone can report posts" ON public.posts_moderation;
DROP POLICY IF EXISTS "Anyone can report profiles" ON public.profiles_moderation;
DROP POLICY IF EXISTS "Authenticated users can create flags" ON public.fragment_flags;
DROP POLICY IF EXISTS "Authenticated users can create user reports" ON public.user_reports;
DROP POLICY IF EXISTS "Moderators can insert flag resolutions" ON public.fragment_flag_resolutions;
DROP POLICY IF EXISTS "Moderators can update flag resolutions" ON public.fragment_flag_resolutions;
DROP POLICY IF EXISTS "Moderators can insert report resolutions" ON public.user_report_resolutions;
DROP POLICY IF EXISTS "Moderators can update report resolutions" ON public.user_report_resolutions;
DROP POLICY IF EXISTS "Moderators can insert moderation history" ON public.moderation_history;
DROP POLICY IF EXISTS "Moderators can update images moderation" ON public.images_moderation;
DROP POLICY IF EXISTS "Moderators can update posts moderation" ON public.posts_moderation;
DROP POLICY IF EXISTS "Moderators can update profiles moderation" ON public.profiles_moderation;
DROP POLICY IF EXISTS "Community mods can resolve posts_moderation for their community" ON public.posts_moderation;
DROP POLICY IF EXISTS "Community mods can delete fragment_flags for their community" ON public.fragment_flags;
DROP POLICY IF EXISTS "Authenticated mods can write audit rows" ON public.moderation_audit_log;
DROP POLICY IF EXISTS "Staff can update message reports" ON public.message_reports;
DROP POLICY IF EXISTS "Admins can delete message reports" ON public.message_reports;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'posts_moderation', 'images_moderation', 'profiles_moderation',
    'fragment_flags', 'user_reports', 'message_reports',
    'fragment_flag_resolutions', 'user_report_resolutions',
    'moderation_history', 'moderation_audit_log', 'blocked_dm_attempts'
  ] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    -- Reads stay, filtered by the existing SELECT policies (staff, reporter,
    -- community mods, the reported user's own resolution).
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Posts, comments and messages: writes through the server only
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can insert own fragments" ON public.fragments;
DROP POLICY IF EXISTS "Users can update own fragments" ON public.fragments;
DROP POLICY IF EXISTS "Moderators can moderate fragments" ON public.fragments;
DROP POLICY IF EXISTS "Authenticated users can insert comments" ON public.fragment_comments;
DROP POLICY IF EXISTS "Users can update own comments" ON public.fragment_comments;
DROP POLICY IF EXISTS "Moderators can moderate comments" ON public.fragment_comments;
DROP POLICY IF EXISTS "Participants can insert messages" ON public.messages;
DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;
DROP POLICY IF EXISTS "Senders can delete own messages" ON public.messages;

REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.fragments, public.fragment_comments, public.messages
  FROM PUBLIC, anon, authenticated;
-- messages never had a user DELETE policy; make that explicit.
REVOKE DELETE ON TABLE public.messages FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fragments, public.fragment_comments, public.messages
  TO service_role;

-- The message rate backstop (002) only counted user requests. Messages are
-- now written by the service role, so it counts per sender for every role
-- that can write (30 per sender per rolling minute). Superusers (migrations,
-- maintenance) are not limited.
CREATE OR REPLACE FUNCTION public.check_message_rate_limit() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  -- SECURITY DEFINER, so current_user is the owner: the API role is in 'role'.
  IF COALESCE(current_setting('role', true), 'none')
       NOT IN ('anon', 'authenticated', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id IS NOT NULL AND (
    SELECT count(*) FROM messages m
     WHERE m.sender_id = NEW.sender_id
       AND m.created_at > now() - interval '60 seconds'
  ) >= 30 THEN
    RAISE EXCEPTION 'Message rate limit exceeded'
      USING ERRCODE = '54000';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_message_rate_limit() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Report status on fragment_flags and user_reports
-- ----------------------------------------------------------------------------

ALTER TABLE public.fragment_flags
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending' NOT NULL,
  ADD COLUMN IF NOT EXISTS resolved_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS resolved_by uuid,
  ADD COLUMN IF NOT EXISTS admin_notes text;

ALTER TABLE public.user_reports
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending' NOT NULL,
  ADD COLUMN IF NOT EXISTS resolved_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS resolved_by uuid,
  ADD COLUMN IF NOT EXISTS admin_notes text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragment_flags_status_check') THEN
    ALTER TABLE public.fragment_flags
      ADD CONSTRAINT fragment_flags_status_check
      CHECK (status = ANY (ARRAY['pending'::text, 'resolved'::text, 'dismissed'::text]));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_reports_status_check') THEN
    ALTER TABLE public.user_reports
      ADD CONSTRAINT user_reports_status_check
      CHECK (status = ANY (ARRAY['pending'::text, 'resolved'::text, 'dismissed'::text]));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fragment_flags_resolved_by_fkey') THEN
    ALTER TABLE public.fragment_flags
      ADD CONSTRAINT fragment_flags_resolved_by_fkey
      FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_reports_resolved_by_fkey') THEN
    ALTER TABLE public.user_reports
      ADD CONSTRAINT user_reports_resolved_by_fkey
      FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_fragment_flags_pending
  ON public.fragment_flags USING btree (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_user_reports_pending
  ON public.user_reports USING btree (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_posts_moderation_pending
  ON public.posts_moderation USING btree (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_images_moderation_pending
  ON public.images_moderation USING btree (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_profiles_moderation_pending
  ON public.profiles_moderation USING btree (created_at) WHERE status = 'pending';

-- profiles_moderation had no 'resolved' status (posts_moderation got one in
-- the baseline); the queue resolves every kind the same way.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'profiles_moderation_status_check'
       AND pg_get_constraintdef(oid) NOT LIKE '%resolved%'
  ) THEN
    ALTER TABLE public.profiles_moderation DROP CONSTRAINT profiles_moderation_status_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_moderation_status_check') THEN
    ALTER TABLE public.profiles_moderation
      ADD CONSTRAINT profiles_moderation_status_check
      CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'escalated'::text, 'resolved'::text]));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Timed suspensions
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS suspended_until timestamp with time zone;

-- Same guard as the baseline, plus suspended_until.
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR public.is_site_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_admin, false)
       OR COALESCE(NEW.is_moderator, false)
       OR COALESCE(NEW.is_verified, false)
       OR COALESCE(NEW.account_status, 'active') <> 'active'
       OR NEW.suspended_until IS NOT NULL THEN
      RAISE EXCEPTION 'Not allowed to set privileged profile fields'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.is_admin IS DISTINCT FROM OLD.is_admin
     OR NEW.is_moderator IS DISTINCT FROM OLD.is_moderator
     OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until
     OR NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
    RAISE EXCEPTION 'Not allowed to change privileged profile fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- set_account_status gains p_until (suspensions only; NULL = until lifted).
-- The old six-argument version is dropped so PostgREST has one candidate;
-- callers that don't pass p_until behave as before.
DROP FUNCTION IF EXISTS public.set_account_status(uuid, uuid, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.set_account_status(
    p_actor_id uuid,
    p_target_id uuid,
    p_status text,
    p_reason text DEFAULT NULL,
    p_action text DEFAULT NULL,
    p_metadata jsonb DEFAULT '{}'::jsonb,
    p_until timestamp with time zone DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF p_status NOT IN ('active', 'suspended', 'banned') THEN
    RAISE EXCEPTION 'Invalid account status %', p_status USING ERRCODE = '22023';
  END IF;
  IF p_until IS NOT NULL AND p_status <> 'suspended' THEN
    RAISE EXCEPTION 'Only a suspension can have an end time' USING ERRCODE = '22023';
  END IF;
  IF p_until IS NOT NULL AND p_until <= now() THEN
    RAISE EXCEPTION 'Suspension end time must be in the future' USING ERRCODE = '22023';
  END IF;

  UPDATE profiles
     SET account_status = p_status,
         suspended_until = CASE WHEN p_status = 'suspended' THEN p_until END
   WHERE id = p_target_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile % not found', p_target_id USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
  VALUES (
    p_actor_id,
    COALESCE(p_action, 'user.' || p_status),
    'user',
    p_target_id::text,
    p_reason,
    COALESCE(p_metadata, '{}'::jsonb)
      || CASE WHEN p_until IS NOT NULL
              THEN jsonb_build_object('suspended_until', p_until)
              ELSE '{}'::jsonb END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_account_status(uuid, uuid, text, text, text, jsonb, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_account_status(uuid, uuid, text, text, text, jsonb, timestamp with time zone)
  TO service_role;

-- Suspensions whose end time has passed go back to active, with an audit row
-- (actor NULL: the system). Run by /api/cron/lift-suspensions.
CREATE OR REPLACE FUNCTION public.lift_expired_suspensions() RETURNS integer
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_n integer;
BEGIN
  WITH lifted AS (
    UPDATE profiles
       SET account_status = 'active',
           suspended_until = NULL
     WHERE account_status = 'suspended'
       AND suspended_until IS NOT NULL
       AND suspended_until <= now()
    RETURNING id
  ), logged AS (
    INSERT INTO moderation_audit_log (actor_id, action, target_type, target_id, reason, metadata)
    SELECT NULL, 'user.suspension_expired', 'user', id::text, 'Suspension ended', '{}'::jsonb
      FROM lifted
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM logged;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.lift_expired_suspensions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lift_expired_suspensions() TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Warnings
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_warnings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    issued_by uuid,
    reason text NOT NULL,
    -- The queue item it came from, if any (e.g. 'post' + flag id).
    source_kind text,
    source_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    acknowledged_at timestamp with time zone,
    CONSTRAINT user_warnings_pkey PRIMARY KEY (id),
    CONSTRAINT user_warnings_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT user_warnings_issued_by_fkey
      FOREIGN KEY (issued_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT user_warnings_reason_length_check
      CHECK (char_length(reason) BETWEEN 1 AND 1000)
);

CREATE INDEX IF NOT EXISTS idx_user_warnings_user
  ON public.user_warnings USING btree (user_id, created_at DESC);

ALTER TABLE public.user_warnings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_warnings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_warnings TO authenticated;
GRANT ALL ON TABLE public.user_warnings TO service_role;

DROP POLICY IF EXISTS "Users read own warnings, staff read all" ON public.user_warnings;
CREATE POLICY "Users read own warnings, staff read all"
  ON public.user_warnings FOR SELECT
  USING (user_id = auth.uid() OR public.is_site_staff());

-- ----------------------------------------------------------------------------
-- 6. Daily activity (daily active users)
-- ----------------------------------------------------------------------------

-- One row per user per day (Australia/Brisbane), written at most once a day
-- per browser by src/proxy.ts through touch_activity().
CREATE TABLE IF NOT EXISTS public.user_activity_days (
    user_id uuid NOT NULL,
    day date NOT NULL,
    CONSTRAINT user_activity_days_pkey PRIMARY KEY (user_id, day),
    CONSTRAINT user_activity_days_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_activity_days_day
  ON public.user_activity_days USING btree (day);

ALTER TABLE public.user_activity_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_activity_days FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_activity_days TO service_role;

CREATE OR REPLACE FUNCTION public.touch_activity() RETURNS void
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public
    AS $$
  INSERT INTO user_activity_days (user_id, day)
  SELECT auth.uid(), (now() AT TIME ZONE 'Australia/Brisbane')::date
   WHERE auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
  ON CONFLICT DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.touch_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_activity() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Staff alert emails: one per top-priority item
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.staff_alerts (
    dedupe_key text NOT NULL,
    title text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT staff_alerts_pkey PRIMARY KEY (dedupe_key)
);

ALTER TABLE public.staff_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.staff_alerts TO service_role;

-- ----------------------------------------------------------------------------
-- 8. Report items (for stats) and headline stats
-- ----------------------------------------------------------------------------

-- Every report row, open or closed, with when it was opened and closed.
-- Repeat blocked-DM senders aren't rows here (the queue lists them per sender).
CREATE OR REPLACE VIEW public.moderation_report_items AS
  SELECT 'auto'::text AS kind, id::text AS id, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE COALESCE(resolved_at, updated_at) END AS resolved_at,
         status = 'pending' AS is_open
    FROM public.posts_moderation
  UNION ALL
  SELECT 'post', id::text, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE resolved_at END,
         status = 'pending'
    FROM public.fragment_flags
  UNION ALL
  SELECT 'user', id::text, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE resolved_at END,
         status = 'pending'
    FROM public.user_reports
  UNION ALL
  SELECT 'profile', id::text, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE COALESCE(resolved_at, updated_at) END,
         status = 'pending'
    FROM public.profiles_moderation
  UNION ALL
  SELECT 'message', id::text, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE resolved_at END,
         status = 'pending'
    FROM public.message_reports
  UNION ALL
  SELECT 'image', id::text, created_at,
         CASE WHEN status = 'pending' THEN NULL ELSE COALESCE(resolved_at, updated_at) END,
         status = 'pending'
    FROM public.images_moderation;

REVOKE ALL ON TABLE public.moderation_report_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.moderation_report_items TO service_role;

-- Headline numbers for /admin, for today (since midnight Brisbane time), the
-- last 7 days and the last 30 days (each including today). Service role only.
CREATE OR REPLACE FUNCTION public.admin_headline_stats() RETURNS jsonb
    LANGUAGE plpgsql
    STABLE
    SET search_path = public
    AS $$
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
                   AND published_at >= v_from AND published_at <= now()),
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
$$;

REVOKE ALL ON FUNCTION public.admin_headline_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_headline_stats() TO service_role;

-- Find accounts by email (auth.users isn't reachable through the API).
-- Case-insensitive substring match; at most 20. Service role only.
CREATE OR REPLACE FUNCTION public.admin_find_users_by_email(p_query text)
RETURNS TABLE (id uuid, email text)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT u.id, u.email::text
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
   WHERE char_length(btrim(COALESCE(p_query, ''))) >= 3
     AND u.email ILIKE '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
   ORDER BY u.email
   LIMIT 20;
$$;

REVOKE ALL ON FUNCTION public.admin_find_users_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_find_users_by_email(text) TO service_role;

COMMIT;
