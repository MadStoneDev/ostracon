-- ============================================================================
-- 028_scheduled_quote_unpublished
--
-- Phase F, prompt 31 (F.31): a scheduled quote post is checked again when
-- the scheduled publishing job runs (GET /api/cron/publish-scheduled). If
-- the post it quotes is gone or can't be quoted any more, the job moves it
-- back to drafts and tells the writer. Runs after 027.
--
--   * notifications.type may be 'scheduled_unpublished' (written by the
--     server with the service role; create_notification() isn't used, so
--     no client can send it).
--   * push_outbox.category may be 'post_status' (the push about it, which
--     carries no post text).
--
-- Both constraints are re-created with every value they allowed before,
-- plus the new one. One transaction; safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
    'like'::text, 'reaction'::text, 'comment'::text, 'reply'::text,
    'comment_reaction'::text, 'follow'::text, 'repost'::text, 'quote'::text,
    'message'::text, 'mention'::text, 'community_invite'::text,
    'community_join_approved'::text, 'community_join_rejected'::text,
    'appeal_approved'::text, 'appeal_rejected'::text, 'age_warning'::text,
    'moderation_action'::text, 'scheduled_unpublished'::text
  ]));

ALTER TABLE public.push_outbox DROP CONSTRAINT IF EXISTS push_outbox_category_check;
ALTER TABLE public.push_outbox
  ADD CONSTRAINT push_outbox_category_check CHECK (category = ANY (ARRAY[
    'message'::text, 'message_request'::text, 'reply'::text,
    'follow'::text, 'chapter'::text, 'priority_report'::text, 'reaction'::text,
    'post_status'::text
  ]));

COMMIT;
