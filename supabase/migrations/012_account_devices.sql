-- ============================================================================
-- 012_account_devices
--
-- Phase E, prompt 5: multiple accounts and device linking for moderation.
--
--   1. account_devices: which accounts have signed in on the same browser or
--      device. The web app keeps a random device id in an httpOnly cookie
--      (the native apps keep one per install) and stores only a keyed hash
--      of it (HMAC-SHA256, hex). One row per device and account, with when
--      it was first and last seen. Staff only: users never see it, and it is
--      not in the data export.
--   2. record_account_device(hash, user): adds the row or bumps last_seen.
--   3. accounts_sharing_device(user): the other accounts seen on any of this
--      account's devices, for "Accounts on this device" on the admin user
--      page.
--
-- Everything here is service role only (no RLS policies, no grants to anon or
-- authenticated). Signed-in accounts themselves are kept in the browser (an
-- encrypted httpOnly cookie), not in the database.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. account_devices
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.account_devices (
  device_hash   text NOT NULL,
  user_id       uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  first_seen_at timestamp with time zone NOT NULL DEFAULT now(),
  last_seen_at  timestamp with time zone NOT NULL DEFAULT now(),
  -- Sign-ins, switches and (at most daily) visits recorded on this device.
  seen_count    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (device_hash, user_id)
);

ALTER TABLE public.account_devices DROP CONSTRAINT IF EXISTS account_devices_hash_format;
ALTER TABLE public.account_devices
  ADD CONSTRAINT account_devices_hash_format CHECK (device_hash ~ '^[0-9a-f]{64}$');

CREATE INDEX IF NOT EXISTS account_devices_user_idx ON public.account_devices (user_id);

ALTER TABLE public.account_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_devices TO service_role;

COMMENT ON TABLE public.account_devices IS
  'Accounts seen on the same browser or device (keyed hash of a device id). Staff only.';

-- ----------------------------------------------------------------------------
-- 2. record_account_device
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_account_device(p_device_hash text, p_user_id uuid)
RETURNS void
    LANGUAGE sql
    SET search_path = public
    AS $$
  INSERT INTO account_devices (device_hash, user_id)
  VALUES (p_device_hash, p_user_id)
  ON CONFLICT (device_hash, user_id) DO UPDATE
     SET last_seen_at = now(),
         seen_count = account_devices.seen_count + 1;
$$;

REVOKE ALL ON FUNCTION public.record_account_device(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_account_device(text, uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. accounts_sharing_device
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accounts_sharing_device(p_user_id uuid)
RETURNS TABLE (
    user_id uuid,
    username text,
    shared_devices integer,
    last_seen_at timestamp with time zone
)
    LANGUAGE sql
    STABLE
    SET search_path = public
    AS $$
  SELECT other.user_id,
         p.username,
         count(DISTINCT other.device_hash)::integer,
         max(other.last_seen_at)
    FROM account_devices mine
    JOIN account_devices other
      ON other.device_hash = mine.device_hash
     AND other.user_id <> mine.user_id
    LEFT JOIN profiles p ON p.id = other.user_id
   WHERE mine.user_id = p_user_id
   GROUP BY other.user_id, p.username
   ORDER BY max(other.last_seen_at) DESC
   LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.accounts_sharing_device(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accounts_sharing_device(uuid) TO service_role;

COMMIT;
