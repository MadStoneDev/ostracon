-- ============================================================================
-- 016_expo_push_tickets
--
-- Phase F (F.10), WEB-CHANGES #12: native pushes go through Expo's push
-- service. Each accepted push comes back with a ticket id; 15 minutes or more
-- later the push-flush cron asks Expo for its receipt, deletes the device's
-- token if the receipt says DeviceNotRegistered, and logs other errors
-- (src/lib/push/expo.ts). push_tickets keeps the ticket ids waiting for a
-- receipt, with the token and account they were for. Rows are deleted once
-- their receipt is read, or after a day. Service role only.
--
-- One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.push_tickets (
  ticket_id  text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  token      text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_tickets_created ON public.push_tickets (created_at);

ALTER TABLE public.push_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_tickets FROM anon, authenticated;
GRANT ALL ON TABLE public.push_tickets TO service_role;

COMMIT;
