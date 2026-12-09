-- ============================================================================
-- 018_comment_likes_settings
--
-- Phase F (F.14). The last two things signed-in clients still wrote straight
-- to the database without the server's rules:
--
--   1. Comment likes (comment_reactions). Signed-in clients can no longer
--      insert or delete rows: liking and unliking go through the server
--      (PUT/DELETE /api/comments/:id/reactions, and the web's server action,
--      which run the same code), which checks blocks, keeps anonymous
--      authors anonymous, rate limits and notifies. Reading is unchanged.
--   2. profile_private.settings. Ordinary preferences (filters, message and
--      privacy choices, notification switches, digest) stay writable by the
--      user. A list of server-only keys (the NSFW opt-in, date of birth and
--      age, moderation and account state, billing and Ostracon+) can't be
--      added or changed by a signed-in client: the server keeps those in
--      their own guarded columns and tables, and a copy in settings must
--      never be mistaken for them. A stored value left as it is, or dropped,
--      is fine, so clients that send the whole settings object back keep
--      working. settings must be a JSON object. No key moves and no stored
--      value changes.
--
-- Marking conversations and notifications read stays a direct write
-- (docs/api.md).
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Comment likes: server only
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can insert own comment reactions" ON public.comment_reactions;
DROP POLICY IF EXISTS "Users can delete own comment reactions" ON public.comment_reactions;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.comment_reactions FROM anon, authenticated;

-- Reading stays as it was ("Anyone can read comment reactions").

-- ----------------------------------------------------------------------------
-- 2. Server-only settings keys
-- ----------------------------------------------------------------------------

-- Keep in step with src/lib/settings/server-only.ts (a unit test checks).
CREATE OR REPLACE FUNCTION public.settings_key_is_server_only(p_key text)
RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    SET search_path = public
    AS $$
  SELECT p_key = ANY (ARRAY[
           -- NSFW opt-in
           'allow_sensitive_content', 'show_nsfw', 'show_nsfw_changed_at', 'nsfw', 'app_nsfw',
           -- Date of birth and age
           'date_of_birth', 'dob', 'birth_date', 'birthday', 'age', 'age_verified', 'is_adult',
           -- Moderation and account state
           'account_status', 'suspended_until', 'is_suspended', 'is_banned',
           'role', 'is_admin', 'is_staff', 'is_moderator',
           -- Billing and Ostracon+
           'stripe_customer_id', 'subscription', 'subscription_status', 'subscription_tier',
           'billing', 'plus', 'ostracon_plus', 'is_plus', 'supporter', 'is_supporter',
           'entitlements'
         ])
      OR p_key LIKE ANY (ARRAY[
           'nsfw\_%', 'age\_%', 'moderation\_%', 'billing\_%', 'stripe\_%',
           'subscription\_%', 'plus\_%', 'supporter\_%'
         ]);
$$;

GRANT EXECUTE ON FUNCTION public.settings_key_is_server_only(text) TO anon, authenticated, service_role;

-- As in migration 007, plus the settings checks.
CREATE OR REPLACE FUNCTION public.guard_profile_private() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_key text;
  v_old jsonb;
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

  -- settings: a JSON object, and no server-only key added or changed.
  -- (Admins included: the server writes these with the service role.)
  IF TG_OP = 'INSERT' OR NEW.settings IS DISTINCT FROM OLD.settings THEN
    -- (An insert without settings gets the column default, '{}'.)
    IF NEW.settings IS NULL OR jsonb_typeof(NEW.settings) <> 'object' THEN
      RAISE EXCEPTION 'settings must be a JSON object'
        USING ERRCODE = '22023';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      v_old := OLD.settings;
    ELSE
      -- An upsert runs this INSERT check before it turns into an update:
      -- compare with the stored row, if there is one (the owner can read it).
      SELECT p.settings INTO v_old FROM profile_private p WHERE p.user_id = NEW.user_id;
    END IF;
    IF v_old IS NULL OR jsonb_typeof(v_old) <> 'object' THEN
      v_old := '{}'::jsonb;
    END IF;
    FOR v_key IN SELECT jsonb_object_keys(NEW.settings) LOOP
      IF public.settings_key_is_server_only(v_key)
         AND (NOT v_old ? v_key OR NEW.settings -> v_key IS DISTINCT FROM v_old -> v_key) THEN
        RAISE EXCEPTION 'The "%" setting can only be changed by Ostracon', v_key
          USING ERRCODE = '42501';
      END IF;
    END LOOP;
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

-- The trigger itself is unchanged (baseline: trg_profile_private_guard,
-- BEFORE INSERT OR UPDATE); recreate it in case it went missing.
DROP TRIGGER IF EXISTS trg_profile_private_guard ON public.profile_private;
CREATE TRIGGER trg_profile_private_guard
  BEFORE INSERT OR UPDATE ON public.profile_private
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_private();

COMMIT;
