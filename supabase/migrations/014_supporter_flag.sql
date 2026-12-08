-- ============================================================================
-- 014_supporter_flag
--
-- Phase F (F.10), WEB-CHANGES #9: who is an Ostracon+ supporter, readable by
-- anyone (the badge on profiles), without exposing anything else about
-- subscriptions (plan, dates, Stripe ids stay service role only).
--
--   supporter_ids(ids uuid[]) -> setof uuid: which of these profiles are
--     supporters now. Up to 200 ids a call.
--   is_supporter(id uuid) -> boolean: the same for one profile.
--
-- A supporter has a subscription that is 'active' or 'past_due' (Stripe is
-- retrying a payment) whose period hasn't ended: the same rule as the web
-- (src/lib/entitlements.ts). Computed on every call, so a lapsed period
-- stops counting without a job. Callable by anon and authenticated; SECURITY
-- DEFINER so it can read subscriptions, which they can't.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.supporter_ids(p_ids uuid[])
RETURNS SETOF uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  IF p_ids IS NULL THEN
    RETURN;
  END IF;
  IF cardinality(p_ids) > 200 THEN
    RAISE EXCEPTION 'Up to 200 ids at a time' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT DISTINCT s.profile_id
      FROM subscriptions s
     WHERE s.profile_id = ANY (p_ids)
       AND s.status IN ('active', 'past_due')
       AND (s.current_period_end IS NULL OR s.current_period_end > now());
END $$;

CREATE OR REPLACE FUNCTION public.is_supporter(p_id uuid)
RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.supporter_ids(ARRAY[p_id]));
$$;

REVOKE ALL ON FUNCTION public.supporter_ids(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_supporter(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.supporter_ids(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_supporter(uuid) TO anon, authenticated, service_role;

COMMIT;
