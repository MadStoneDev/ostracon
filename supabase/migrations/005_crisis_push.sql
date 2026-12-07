-- ============================================================================
-- 005_crisis_push
--
-- Run after 004_terms_acceptance.sql. Paste into Supabase Studio's SQL editor
-- and run once. It runs in one transaction, so a failure applies nothing, and
-- a second run changes nothing.
--
-- 1. Blocked DM text is kept for 90 days. blocked_dm_attempts.content may now
--    be NULL; purge_blocked_dm_text() (service role only, run daily by
--    /api/cron/purge-blocked-dms) clears the text of blocks older than 90
--    days and stamps content_purged_at. Sender, conversation, category, time
--    and review state are kept.
--
-- 2. Post flags can point at a comment. posts_moderation.comment_id records
--    which comment an auto-flag is about (self-harm language in a comment
--    goes to the top of /admin/reports). It is cleared if the comment is
--    deleted; the flag stays.
--
-- 3. Following a story. series_follows records who follows which series
--    (author + series slug). Users can read, add and remove only their own
--    rows. New chapters in a followed series send a push.
--
-- 4. Push batching. push_outbox holds every push the app wants to send;
--    push_delivery_state holds when each user was last pushed. The app sends
--    at once only if claim_push_slot() says the user hasn't had a push in the
--    last 60 seconds (top-priority staff pushes have their own slot);
--    otherwise the item waits and /api/cron/push-flush sends everything
--    waiting as one summary. take_pending_pushes() marks a user's waiting
--    items sent and returns them, so two senders never send the same item.
--    dedupe_key stops the same event (e.g. a scheduled chapter seen by two
--    cron runs) being queued twice. Service role only.
-- ============================================================================

BEGIN;

-- ===========================================================================
-- 1. Blocked DM text retention
-- ===========================================================================
ALTER TABLE public.blocked_dm_attempts
  ALTER COLUMN content DROP NOT NULL;

ALTER TABLE public.blocked_dm_attempts
  ADD COLUMN IF NOT EXISTS content_purged_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS idx_blocked_dm_attempts_unpurged
  ON public.blocked_dm_attempts USING btree (created_at)
  WHERE content IS NOT NULL;

-- Clear the text of blocked DMs older than p_older_than (default 90 days).
-- Returns how many rows were cleared.
CREATE OR REPLACE FUNCTION public.purge_blocked_dm_text(
    p_older_than interval DEFAULT interval '90 days'
) RETURNS integer
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_older_than IS NULL OR p_older_than < interval '1 day' THEN
    RAISE EXCEPTION 'Retention must be at least a day'
      USING ERRCODE = '22023';
  END IF;

  UPDATE blocked_dm_attempts
     SET content = NULL,
         content_purged_at = now()
   WHERE content IS NOT NULL
     AND created_at < now() - p_older_than;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_blocked_dm_text(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_blocked_dm_text(interval) TO service_role;

-- ===========================================================================
-- 2. posts_moderation.comment_id
-- ===========================================================================
ALTER TABLE public.posts_moderation
  ADD COLUMN IF NOT EXISTS comment_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'posts_moderation_comment_id_fkey'
  ) THEN
    ALTER TABLE public.posts_moderation
      ADD CONSTRAINT posts_moderation_comment_id_fkey
      FOREIGN KEY (comment_id) REFERENCES public.fragment_comments(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_moderation_pending_target
  ON public.posts_moderation USING btree (post_id, comment_id, reason)
  WHERE status = 'pending';

-- ===========================================================================
-- 3. series_follows
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.series_follows (
    user_id uuid NOT NULL,
    author_id uuid NOT NULL,
    series_slug text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT series_follows_pkey PRIMARY KEY (user_id, author_id, series_slug),
    CONSTRAINT series_follows_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT series_follows_author_id_fkey
      FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT series_follows_not_self CHECK (user_id <> author_id),
    CONSTRAINT series_follows_slug_format
      CHECK (series_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(series_slug) <= 200)
);

CREATE INDEX IF NOT EXISTS idx_series_follows_series
  ON public.series_follows USING btree (author_id, series_slug);

ALTER TABLE public.series_follows ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.series_follows FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.series_follows TO authenticated;
GRANT ALL ON TABLE public.series_follows TO service_role;

DROP POLICY IF EXISTS "Users can read own series follows" ON public.series_follows;
CREATE POLICY "Users can read own series follows"
  ON public.series_follows FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can follow series" ON public.series_follows;
CREATE POLICY "Users can follow series"
  ON public.series_follows FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can unfollow series" ON public.series_follows;
CREATE POLICY "Users can unfollow series"
  ON public.series_follows FOR DELETE
  USING (auth.uid() = user_id);

-- ===========================================================================
-- 4. Push outbox and batching
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.push_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    category text NOT NULL,
    title text NOT NULL,
    body text DEFAULT '' NOT NULL,
    url text DEFAULT '/notifications' NOT NULL,
    tag text,
    priority boolean DEFAULT false NOT NULL,
    dedupe_key text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT push_outbox_pkey PRIMARY KEY (id),
    CONSTRAINT push_outbox_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT push_outbox_category_check CHECK (category = ANY (ARRAY[
      'message'::text, 'message_request'::text, 'reply'::text,
      'follow'::text, 'chapter'::text, 'priority_report'::text
    ])),
    CONSTRAINT push_outbox_url_check CHECK (url ~ '^/[^/]'),
    CONSTRAINT push_outbox_length_check CHECK (
      char_length(title) <= 200 AND char_length(body) <= 500
      AND char_length(url) <= 500
    )
);

-- Full (not partial) so the app can upsert on (user_id, dedupe_key); NULL
-- keys never collide.
CREATE UNIQUE INDEX IF NOT EXISTS push_outbox_dedupe
  ON public.push_outbox USING btree (user_id, dedupe_key);

CREATE INDEX IF NOT EXISTS idx_push_outbox_pending
  ON public.push_outbox USING btree (user_id, created_at)
  WHERE sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_push_outbox_sent
  ON public.push_outbox USING btree (sent_at)
  WHERE sent_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.push_delivery_state (
    user_id uuid NOT NULL,
    last_sent_at timestamp with time zone,
    last_priority_sent_at timestamp with time zone,
    CONSTRAINT push_delivery_state_pkey PRIMARY KEY (user_id),
    CONSTRAINT push_delivery_state_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_delivery_state ENABLE ROW LEVEL SECURITY;

-- Service role only: no user policies, no user privileges.
REVOKE ALL ON TABLE public.push_outbox FROM anon, authenticated;
REVOKE ALL ON TABLE public.push_delivery_state FROM anon, authenticated;
GRANT ALL ON TABLE public.push_outbox TO service_role;
GRANT ALL ON TABLE public.push_delivery_state TO service_role;

-- True (and records the time) if the user may be pushed now: no push in the
-- last p_gap. Top-priority pushes use their own slot, so a burst of ordinary
-- pushes never delays one. Atomic: of two callers at once, one wins.
CREATE OR REPLACE FUNCTION public.claim_push_slot(
    p_user_id uuid,
    p_priority boolean DEFAULT false,
    p_gap interval DEFAULT interval '60 seconds'
) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
DECLARE
  v_claimed uuid;
BEGIN
  IF p_priority THEN
    INSERT INTO push_delivery_state AS s (user_id, last_priority_sent_at)
    VALUES (p_user_id, now())
    ON CONFLICT (user_id) DO UPDATE
       SET last_priority_sent_at = now()
     WHERE s.last_priority_sent_at IS NULL
        OR s.last_priority_sent_at <= now() - p_gap
    RETURNING s.user_id INTO v_claimed;
  ELSE
    INSERT INTO push_delivery_state AS s (user_id, last_sent_at)
    VALUES (p_user_id, now())
    ON CONFLICT (user_id) DO UPDATE
       SET last_sent_at = now()
     WHERE s.last_sent_at IS NULL
        OR s.last_sent_at <= now() - p_gap
    RETURNING s.user_id INTO v_claimed;
  END IF;
  RETURN v_claimed IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_push_slot(uuid, boolean, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_slot(uuid, boolean, interval) TO service_role;

-- Mark every waiting push for a user as sent and return them, oldest first.
CREATE OR REPLACE FUNCTION public.take_pending_pushes(p_user_id uuid)
RETURNS SETOF public.push_outbox
    LANGUAGE sql
    SET search_path = public
    AS $$
  WITH taken AS (
    UPDATE push_outbox
       SET sent_at = now()
     WHERE id IN (
       SELECT id FROM push_outbox
        WHERE user_id = p_user_id AND sent_at IS NULL
        FOR UPDATE SKIP LOCKED
     )
    RETURNING *
  )
  SELECT * FROM taken ORDER BY created_at;
$$;

REVOKE ALL ON FUNCTION public.take_pending_pushes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_pending_pushes(uuid) TO service_role;

COMMIT;
