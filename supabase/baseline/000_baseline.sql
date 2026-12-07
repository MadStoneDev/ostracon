-- ============================================================================
-- Ostracon baseline schema (public schema only)
--
-- For a brand-new, empty self-hosted Supabase database. Paste into Supabase
-- Studio's SQL editor and run once. It runs in a single transaction, so if any
-- statement fails nothing is applied.
--
-- Built from:
--   * backup.sql (pg_dump of the old database, Nov 2025): public schema only,
--     no data except seed rows, nothing from auth/storage/realtime/vault etc.
--   * supabase/migrations/001-017, folded in so this is the final schema.
--
-- Deliberate changes versus "dump + migrations replayed verbatim":
--   * Duplicates removed: 002's unique constraints and most of its indexes
--     already existed in the dump; 003's two member-count triggers would have
--     double counted alongside the dump's existing trigger; dump RLS policies
--     that 001 re-created under a new name are kept only once (001's version).
--   * Data-only statements (002 orphan cleanup, 003/016 backfills) omitted.
--   * 016's copy_community_to_report() is fixed (see comment on the function).
--   * The 8 explicit sexual/kink tags from 010's seed are not inserted.
--   * The four tables the app listens to over Realtime are added to the
--     supabase_realtime publication (the old dump had none).
--
-- Security fixes on top of that (search for "Fix A<n>"):
--   A1 profiles: trigger stops users changing is_admin, is_moderator,
--      account_status, is_verified (service role/admin only).
--   A2 subscriptions: written only by the service role.
--   A3 conversation_participants: read only your conversations' participants;
--      only the conversation initiator inserts participants.
--   A4 community_members/join requests: scoped to the caller's own community;
--      self-join only for open communities, as a plain member, when not banned.
--   A5 date of birth, settings (content filters, tag block/mute lists, digest and
--      notification preferences) and stripe_customer_id moved from profiles to
--      owner-only profile_private. stripe_customer_id is service-role only.
--      get_allow_messages() exposes only the allow_messages setting to others.
--   A11 message requests: only a participant who is not the initiator can set a
--      conversation to accepted; 1:1 conversations start as requests and are
--      auto-accepted only when the recipient follows the initiator.
--   A12 set_account_status(): service-role only; updates account_status and
--      writes moderation_audit_log in one transaction.
--   A6 fragments: read policy respects drafts, deleted_at, future published_at
--      and visibility (authors always see their own).
--   A7 fragment_comments: soft-deleted comments hidden.
--   A8 notifications: no direct user inserts; use create_notification().
--   A9 one open age warning per user (unique partial index).
--   A10 duplicate profile_photos index dropped.
-- Also: trigger functions that maintain moderation/count tables run as security
-- definer (they silently failed under RLS before); users can only appeal their own
-- resolutions and can read them; comment edit history is trigger-only; age warnings
-- can only be acknowledged by the warned user; minimum age 21 (profile_private).
-- Schema also matches the app code (join requests, appeals, messages media,
-- notification types, posts_moderation 'resolved', resolution columns).
-- ============================================================================

BEGIN;

SET check_function_bodies = false;
SET search_path = public, extensions;

-- ======================================================================
-- EXTENSIONS
-- ======================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- ======================================================================
-- TABLES (from backup.sql, with migration columns folded in)
-- ======================================================================

CREATE TABLE public.blocked_users (
    blocker_id uuid NOT NULL,
    blocked_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT blocked_users_check CHECK ((blocker_id <> blocked_id))
);

CREATE TABLE public.comment_edit_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    comment_id uuid NOT NULL,
    previous_content text NOT NULL,
    edited_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.comment_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    comment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    type uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.communities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    display_name text NOT NULL,
    description text,
    avatar_url text,
    cover_url text,
    cover_position jsonb DEFAULT '{"x": 0, "y": 0}'::jsonb,
    is_nsfw boolean DEFAULT false,
    rules jsonb DEFAULT '[]'::jsonb,
    join_type text DEFAULT 'open'::text,
    join_fee numeric DEFAULT 0,
    member_count integer DEFAULT 0,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    post_permission text DEFAULT 'members'::text NOT NULL,
    CONSTRAINT communities_join_type_check CHECK ((join_type = ANY (ARRAY['open'::text, 'approval_required'::text, 'paid'::text]))),
    CONSTRAINT name_format CHECK ((name ~ '^[a-z0-9-]+$'::text)),
    CONSTRAINT name_length CHECK (((char_length(name) >= 3) AND (char_length(name) <= 50))),
    CONSTRAINT communities_post_permission_valid CHECK ((post_permission = ANY (ARRAY['members'::text, 'mods'::text, 'approval'::text])))
);

-- status/created_at match the code (requested_at was never read by the code;
-- the UI maps created_at to its own requested_at field).
CREATE TABLE public.community_join_requests (
    community_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT community_join_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

CREATE TABLE public.community_members (
    user_id uuid NOT NULL,
    community_id uuid NOT NULL,
    role text DEFAULT 'member'::text,
    show_in_feed boolean DEFAULT true,
    joined_at timestamp with time zone DEFAULT now(),
    CONSTRAINT community_members_role_check CHECK ((role = ANY (ARRAY['member'::text, 'moderator'::text, 'admin'::text])))
);

CREATE TABLE public.conversation_participants (
    conversation_id uuid NOT NULL,
    user_id uuid NOT NULL,
    last_read_at timestamp with time zone,
    joined_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text,
    is_group boolean DEFAULT false,
    last_message_at timestamp with time zone,
    last_message_preview text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    is_accepted boolean DEFAULT true NOT NULL,
    initiated_by uuid
);

-- appealed_by renamed to user_id, reviewer_notes added and status widened to
-- match the code (appeal-actions.ts, moderation-dashboard.tsx).
CREATE TABLE public.flag_appeals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    resolution_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'pending'::text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_notes jsonb DEFAULT '[]'::jsonb,
    reviewer_notes text,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT flag_appeals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'reviewing'::text, 'approved'::text, 'rejected'::text, 'upheld'::text, 'overturned'::text])))
);

CREATE TABLE public.follows (
    follower_id uuid NOT NULL,
    following_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT follows_check CHECK ((follower_id <> following_id))
);

CREATE TABLE public.fragment_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fragment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    parent_id uuid,
    content text NOT NULL,
    is_edited boolean DEFAULT false,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT comment_length CHECK ((char_length(content) > 0))
);

CREATE TABLE public.fragment_flag_resolutions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fragment_id uuid NOT NULL,
    status text DEFAULT 'pending'::text,
    action_taken text,
    flag_count integer DEFAULT 0,
    priority text GENERATED ALWAYS AS (
CASE
    WHEN (flag_count >= 10) THEN 'urgent'::text
    WHEN (flag_count >= 5) THEN 'high'::text
    WHEN (flag_count >= 3) THEN 'medium'::text
    ELSE 'low'::text
END) STORED,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    resolution text,
    resolution_notes jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT fragment_flag_resolutions_action_taken_check CHECK ((action_taken = ANY (ARRAY['removed'::text, 'warning_issued'::text, 'no_action'::text, 'edited'::text, 'nsfw_marked'::text]))),
    CONSTRAINT fragment_flag_resolutions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'under_review'::text, 'resolved'::text, 'appealed'::text])))
);

CREATE TABLE public.fragment_flags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid NOT NULL,
    fragment_id uuid NOT NULL,
    reason text NOT NULL,
    details text,
    created_at timestamp with time zone DEFAULT now(),
    community_id uuid
);

CREATE TABLE public.fragment_reaction_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type text NOT NULL,
    emoji text,
    display_order integer DEFAULT 0,
    is_active boolean DEFAULT true
);

CREATE TABLE public.fragment_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fragment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    type uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.fragments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    community_id uuid,
    title text,
    content text NOT NULL,
    is_draft boolean DEFAULT false,
    is_nsfw boolean DEFAULT false,
    reactions_open boolean DEFAULT true,
    comments_open boolean DEFAULT true,
    deleted_at timestamp with time zone,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    theme_id uuid,
    series_slug text,
    series_title text,
    series_position integer,
    visibility text DEFAULT 'public'::text NOT NULL,
    CONSTRAINT content_length CHECK ((char_length(content) > 0)),
    CONSTRAINT fragments_series_slug_format CHECK (((series_slug IS NULL) OR (series_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text))),
    CONSTRAINT fragments_series_title_with_slug CHECK ((((series_slug IS NULL) AND (series_title IS NULL)) OR ((series_slug IS NOT NULL) AND (series_title IS NOT NULL)))),
    CONSTRAINT fragments_series_position_requires_slug CHECK (((series_position IS NULL) OR (series_slug IS NOT NULL))),
    CONSTRAINT fragments_visibility_valid CHECK ((visibility = ANY (ARRAY['public'::text, 'followers'::text, 'mutuals'::text, 'ghost'::text])))
);

CREATE TABLE public.fragments_tags (
    fragment_id uuid NOT NULL,
    tag_id uuid NOT NULL
);

CREATE TABLE public.images_moderation (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    image_url text NOT NULL,
    uploaded_by uuid,
    reported_by uuid,
    assigned_to uuid,
    reason text NOT NULL,
    risk_level text DEFAULT 'medium'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    sightengine_data jsonb,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    CONSTRAINT images_moderation_risk_level_check CHECK ((risk_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))),
    CONSTRAINT images_moderation_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'escalated'::text])))
);

CREATE TABLE public.message_reactions (
    message_id uuid NOT NULL,
    user_id uuid NOT NULL,
    emojis jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    sender_id uuid,
    content text,
    message_type text DEFAULT 'text'::text,
    media_url text,
    media_type text,
    is_deleted boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT messages_message_type_check CHECK ((message_type = ANY (ARRAY['text'::text, 'image'::text, 'gif'::text, 'voice'::text, 'file'::text, 'system'::text])))
);

CREATE TABLE public.moderation_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    moderator_id uuid NOT NULL,
    action_type text NOT NULL,
    fragment_id uuid,
    user_id uuid,
    flag_id uuid,
    report_id uuid,
    resolution_id uuid,
    appeal_id uuid,
    action_details jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.muted_conversations (
    user_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    muted_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.muted_users (
    muter_id uuid NOT NULL,
    muted_id uuid NOT NULL,
    muted_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT muted_users_check CHECK ((muter_id <> muted_id))
);

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    actor_id uuid,
    type text NOT NULL,
    fragment_id uuid,
    comment_id uuid,
    conversation_id uuid,
    read boolean DEFAULT false,
    expires_at timestamp with time zone DEFAULT (now() + '90 days'::interval),
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT notifications_type_check CHECK ((type = ANY (ARRAY['like'::text, 'reaction'::text, 'comment'::text, 'comment_reaction'::text, 'follow'::text, 'repost'::text, 'message'::text, 'mention'::text, 'community_invite'::text, 'community_join_approved'::text, 'community_join_rejected'::text, 'appeal_approved'::text, 'appeal_rejected'::text, 'age_warning'::text, 'moderation_action'::text])))
);

CREATE TABLE public.posts_moderation (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    post_id uuid NOT NULL,
    reported_by uuid,
    assigned_to uuid,
    reason text NOT NULL,
    risk_level text DEFAULT 'medium'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    community_id uuid,
    CONSTRAINT posts_moderation_risk_level_check CHECK ((risk_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))),
    CONSTRAINT posts_moderation_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'escalated'::text, 'resolved'::text])))
);

CREATE TABLE public.profile_photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    photo_url text NOT NULL,
    display_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    username text NOT NULL,
    avatar_url text,
    cover_url text,
    cover_position jsonb DEFAULT '{"x": 0, "y": 0}'::jsonb,
    bio text,
    is_moderator boolean DEFAULT false,
    is_private boolean DEFAULT false,
    account_status text DEFAULT 'active'::text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    is_admin boolean DEFAULT false,
    is_verified boolean DEFAULT false,
    CONSTRAINT profiles_account_status_check CHECK ((account_status = ANY (ARRAY['active'::text, 'suspended'::text, 'banned'::text, 'deactivated'::text]))),
    CONSTRAINT username_format CHECK ((username ~ '^[a-zA-Z0-9_]+$'::text)),
    CONSTRAINT username_length CHECK (((char_length(username) >= 3) AND (char_length(username) <= 30)))
);

CREATE TABLE public.profiles_moderation (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reported_user_id uuid NOT NULL,
    reported_by uuid,
    assigned_to uuid,
    reason text NOT NULL,
    risk_level text DEFAULT 'medium'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    CONSTRAINT profiles_moderation_risk_level_check CHECK ((risk_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))),
    CONSTRAINT profiles_moderation_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'escalated'::text])))
);

-- Same changes as flag_appeals.
CREATE TABLE public.report_appeals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    resolution_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'pending'::text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_notes jsonb DEFAULT '[]'::jsonb,
    reviewer_notes text,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT report_appeals_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'reviewing'::text, 'approved'::text, 'rejected'::text, 'upheld'::text, 'overturned'::text])))
);

CREATE TABLE public.saved_fragments (
    user_id uuid NOT NULL,
    fragment_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.subscription_packages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    display_name text NOT NULL,
    description text,
    price_aud_cents integer DEFAULT 0 NOT NULL,
    max_photos integer DEFAULT 3,
    features jsonb DEFAULT '{}'::jsonb,
    is_active boolean DEFAULT true,
    display_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    stripe_price_id text
);

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    package_id uuid NOT NULL,
    status text DEFAULT 'active'::text,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    stripe_subscription_id text,
    stripe_checkout_id text,
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'cancelled'::text, 'expired'::text, 'past_due'::text, 'paused'::text])))
);

CREATE TABLE public.tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tag text NOT NULL,
    usage_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    colour text,
    slug text NOT NULL,
    category text,
    is_sensitive boolean DEFAULT false NOT NULL,
    description text,
    CONSTRAINT tags_slug_format CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)),
    CONSTRAINT tags_category_valid CHECK (((category IS NULL) OR (category = ANY (ARRAY['kink'::text, 'trigger'::text, 'theme'::text]))))
);

CREATE TABLE public.user_report_resolutions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reported_user_id uuid NOT NULL,
    status text DEFAULT 'pending'::text,
    action_taken text,
    report_count integer DEFAULT 0,
    priority text GENERATED ALWAYS AS (
CASE
    WHEN (report_count >= 10) THEN 'urgent'::text
    WHEN (report_count >= 5) THEN 'high'::text
    WHEN (report_count >= 3) THEN 'medium'::text
    ELSE 'low'::text
END) STORED,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    resolution text,
    resolution_notes jsonb DEFAULT '[]'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT user_report_resolutions_action_taken_check CHECK ((action_taken = ANY (ARRAY['banned'::text, 'suspended'::text, 'warning'::text, 'no_action'::text]))),
    CONSTRAINT user_report_resolutions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'under_review'::text, 'resolved'::text, 'appealed'::text])))
);

CREATE TABLE public.user_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid NOT NULL,
    reported_user_id uuid NOT NULL,
    reason text NOT NULL,
    details text,
    created_at timestamp with time zone DEFAULT now()
);

-- ======================================================================
-- TABLES ADDED BY MIGRATIONS (006 post_themes, 005 reposts, 008 push_tokens, 011 community_bans, 013 moderation_audit_log, 017 age_verification_warnings)
-- Their keys and foreign keys are in the constraint sections below.
-- ======================================================================

CREATE TABLE public.post_themes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    display_name text NOT NULL,
    emoji_set jsonb DEFAULT '[]'::jsonb NOT NULL,
    color text,
    is_active boolean DEFAULT true,
    display_order integer DEFAULT 0
);

CREATE TABLE public.reposts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    original_fragment_id uuid NOT NULL,
    comment text,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.push_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token text NOT NULL,
    platform text DEFAULT 'web'::text NOT NULL, -- 'web', 'ios', 'android'
    created_at timestamp with time zone DEFAULT now(),
    last_used_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.community_bans (
    community_id uuid NOT NULL,
    user_id uuid NOT NULL,
    banned_by uuid,
    reason text,
    banned_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone
);

CREATE TABLE public.moderation_audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_id uuid,
    action text NOT NULL,      -- e.g. 'user.ban', 'user.promote', 'post.delete', 'report.resolve'
    target_type text,          -- 'user' | 'post' | 'comment' | 'community' | 'report' | 'appeal'
    target_id text,            -- free-form id of the affected entity
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.age_verification_warnings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    issued_by uuid,
    report_id uuid,            -- source user_report id (soft ref; may be deleted)
    reason text,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    acknowledged_at timestamp with time zone,
    resolved_at timestamp with time zone,
    resolution text            -- 'verified', 'suspended', 'dismissed'
    -- 017's UNIQUE (user_id, resolved_at) never fired for open warnings (NULLs are
    -- distinct). The one-open-warning rule is now idx_age_warnings_open (unique, partial).
);

-- Fix A5: private per-user data. Only the owner (and the service role) can read it.
-- settings: content filters, tag blocklist/mutelist, digest/notification prefs.
-- stripe_customer_id: readable by the owner, written only by the service role.
CREATE TABLE public.profile_private (
    user_id uuid NOT NULL,
    date_of_birth date,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    stripe_customer_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- ======================================================================
-- VIEWS
-- ======================================================================

CREATE VIEW public.tag_count_discrepancies AS
 SELECT t.id,
    t.tag,
    t.usage_count AS stored_count,
    count(ft.tag_id) AS actual_count,
    (t.usage_count - count(ft.tag_id)) AS difference
   FROM (public.tags t
     LEFT JOIN public.fragments_tags ft ON ((ft.tag_id = t.id)))
  GROUP BY t.id, t.tag, t.usage_count
 HAVING (t.usage_count <> count(ft.tag_id));

-- ======================================================================
-- PRIMARY KEYS AND UNIQUE CONSTRAINTS
-- ======================================================================

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_pkey PRIMARY KEY (blocker_id, blocked_id);

ALTER TABLE ONLY public.comment_edit_history
    ADD CONSTRAINT comment_edit_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_comment_id_user_id_type_key UNIQUE (comment_id, user_id, type);

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.communities
    ADD CONSTRAINT communities_name_key UNIQUE (name);

ALTER TABLE ONLY public.communities
    ADD CONSTRAINT communities_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.community_join_requests
    ADD CONSTRAINT community_join_requests_pkey PRIMARY KEY (community_id, user_id);

ALTER TABLE ONLY public.community_members
    ADD CONSTRAINT community_members_pkey PRIMARY KEY (user_id, community_id);

ALTER TABLE ONLY public.conversation_participants
    ADD CONSTRAINT conversation_participants_pkey PRIMARY KEY (conversation_id, user_id);

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.flag_appeals
    ADD CONSTRAINT flag_appeals_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_pkey PRIMARY KEY (follower_id, following_id);

ALTER TABLE ONLY public.fragment_comments
    ADD CONSTRAINT fragment_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragment_flag_resolutions
    ADD CONSTRAINT fragment_flag_resolutions_fragment_id_key UNIQUE (fragment_id);

ALTER TABLE ONLY public.fragment_flag_resolutions
    ADD CONSTRAINT fragment_flag_resolutions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragment_flags
    ADD CONSTRAINT fragment_flags_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragment_flags
    ADD CONSTRAINT fragment_flags_reporter_id_fragment_id_key UNIQUE (reporter_id, fragment_id);

ALTER TABLE ONLY public.fragment_reaction_types
    ADD CONSTRAINT fragment_reaction_types_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragment_reaction_types
    ADD CONSTRAINT fragment_reaction_types_type_key UNIQUE (type);

ALTER TABLE ONLY public.fragment_reactions
    ADD CONSTRAINT fragment_reactions_fragment_id_user_id_type_key UNIQUE (fragment_id, user_id, type);

ALTER TABLE ONLY public.fragment_reactions
    ADD CONSTRAINT fragment_reactions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragments
    ADD CONSTRAINT fragments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fragments_tags
    ADD CONSTRAINT fragments_tags_pkey PRIMARY KEY (fragment_id, tag_id);

ALTER TABLE ONLY public.images_moderation
    ADD CONSTRAINT images_moderation_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_pkey PRIMARY KEY (message_id, user_id);

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.muted_conversations
    ADD CONSTRAINT muted_conversations_pkey PRIMARY KEY (user_id, conversation_id);

ALTER TABLE ONLY public.muted_users
    ADD CONSTRAINT muted_users_pkey PRIMARY KEY (muter_id, muted_id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profile_photos
    ADD CONSTRAINT profile_photos_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles_moderation
    ADD CONSTRAINT profiles_moderation_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_username_key UNIQUE (username);

ALTER TABLE ONLY public.report_appeals
    ADD CONSTRAINT report_appeals_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.saved_fragments
    ADD CONSTRAINT saved_fragments_pkey PRIMARY KEY (user_id, fragment_id);

ALTER TABLE ONLY public.subscription_packages
    ADD CONSTRAINT subscription_packages_name_key UNIQUE (name);

ALTER TABLE ONLY public.subscription_packages
    ADD CONSTRAINT subscription_packages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_tag_key UNIQUE (tag);

ALTER TABLE ONLY public.user_report_resolutions
    ADD CONSTRAINT user_report_resolutions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_report_resolutions
    ADD CONSTRAINT user_report_resolutions_reported_user_id_key UNIQUE (reported_user_id);

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_reporter_id_reported_user_id_key UNIQUE (reporter_id, reported_user_id);

-- Keys for the tables added by migrations (were inline in CREATE TABLE).

ALTER TABLE ONLY public.post_themes
    ADD CONSTRAINT post_themes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.post_themes
    ADD CONSTRAINT post_themes_name_key UNIQUE (name);

ALTER TABLE ONLY public.reposts
    ADD CONSTRAINT reposts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reposts
    ADD CONSTRAINT reposts_user_id_original_fragment_id_key UNIQUE (user_id, original_fragment_id);

ALTER TABLE ONLY public.push_tokens
    ADD CONSTRAINT push_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.push_tokens
    ADD CONSTRAINT push_tokens_user_id_token_key UNIQUE (user_id, token);

ALTER TABLE ONLY public.community_bans
    ADD CONSTRAINT community_bans_pkey PRIMARY KEY (community_id, user_id);

ALTER TABLE ONLY public.moderation_audit_log
    ADD CONSTRAINT moderation_audit_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.age_verification_warnings
    ADD CONSTRAINT age_verification_warnings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profile_private
    ADD CONSTRAINT profile_private_pkey PRIMARY KEY (user_id);

-- ======================================================================
-- FOREIGN KEYS (002 delete-rule changes applied in place)
-- ======================================================================

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.blocked_users
    ADD CONSTRAINT blocked_users_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.comment_edit_history
    ADD CONSTRAINT comment_edit_history_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.fragment_comments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.fragment_comments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_type_fkey FOREIGN KEY (type) REFERENCES public.fragment_reaction_types(id);

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.communities
    ADD CONSTRAINT communities_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.community_join_requests
    ADD CONSTRAINT community_join_requests_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_join_requests
    ADD CONSTRAINT community_join_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_members
    ADD CONSTRAINT community_members_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_members
    ADD CONSTRAINT community_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.conversation_participants
    ADD CONSTRAINT conversation_participants_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.conversation_participants
    ADD CONSTRAINT conversation_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.flag_appeals
    ADD CONSTRAINT flag_appeals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.flag_appeals
    ADD CONSTRAINT flag_appeals_resolution_id_fkey FOREIGN KEY (resolution_id) REFERENCES public.fragment_flag_resolutions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.flag_appeals
    ADD CONSTRAINT flag_appeals_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_following_id_fkey FOREIGN KEY (following_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_comments
    ADD CONSTRAINT fragment_comments_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_comments
    ADD CONSTRAINT fragment_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.fragment_comments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_comments
    ADD CONSTRAINT fragment_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_flag_resolutions
    ADD CONSTRAINT fragment_flag_resolutions_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_flag_resolutions
    ADD CONSTRAINT fragment_flag_resolutions_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.fragment_flags
    ADD CONSTRAINT fragment_flags_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_flags
    ADD CONSTRAINT fragment_flags_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_reactions
    ADD CONSTRAINT fragment_reactions_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_reactions
    ADD CONSTRAINT fragment_reactions_type_fkey FOREIGN KEY (type) REFERENCES public.fragment_reaction_types(id);

ALTER TABLE ONLY public.fragment_reactions
    ADD CONSTRAINT fragment_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragments
    ADD CONSTRAINT fragments_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.fragments_tags
    ADD CONSTRAINT fragments_tags_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragments_tags
    ADD CONSTRAINT fragments_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.tags(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragments
    ADD CONSTRAINT fragments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.images_moderation
    ADD CONSTRAINT images_moderation_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.images_moderation
    ADD CONSTRAINT images_moderation_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.images_moderation
    ADD CONSTRAINT images_moderation_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.images_moderation
    ADD CONSTRAINT images_moderation_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_flag_id_fkey FOREIGN KEY (flag_id) REFERENCES public.fragment_flags(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_moderator_id_fkey FOREIGN KEY (moderator_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.user_reports(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_history
    ADD CONSTRAINT moderation_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.muted_conversations
    ADD CONSTRAINT muted_conversations_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.muted_conversations
    ADD CONSTRAINT muted_conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.muted_users
    ADD CONSTRAINT muted_users_muted_id_fkey FOREIGN KEY (muted_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.muted_users
    ADD CONSTRAINT muted_users_muter_id_fkey FOREIGN KEY (muter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.fragment_comments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.profile_photos
    ADD CONSTRAINT profile_photos_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles_moderation
    ADD CONSTRAINT profiles_moderation_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.profiles_moderation
    ADD CONSTRAINT profiles_moderation_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.profiles_moderation
    ADD CONSTRAINT profiles_moderation_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles_moderation
    ADD CONSTRAINT profiles_moderation_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.report_appeals
    ADD CONSTRAINT report_appeals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.report_appeals
    ADD CONSTRAINT report_appeals_resolution_id_fkey FOREIGN KEY (resolution_id) REFERENCES public.user_report_resolutions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.report_appeals
    ADD CONSTRAINT report_appeals_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.saved_fragments
    ADD CONSTRAINT saved_fragments_fragment_id_fkey FOREIGN KEY (fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.saved_fragments
    ADD CONSTRAINT saved_fragments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_package_id_fkey FOREIGN KEY (package_id) REFERENCES public.subscription_packages(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_report_resolutions
    ADD CONSTRAINT user_report_resolutions_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_report_resolutions
    ADD CONSTRAINT user_report_resolutions_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- 006

ALTER TABLE ONLY public.fragments
    ADD CONSTRAINT fragments_theme_id_fkey FOREIGN KEY (theme_id) REFERENCES public.post_themes(id) ON DELETE SET NULL;

-- 015

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_initiated_by_fkey FOREIGN KEY (initiated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 016

ALTER TABLE ONLY public.posts_moderation
    ADD CONSTRAINT posts_moderation_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fragment_flags
    ADD CONSTRAINT fragment_flags_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

-- Foreign keys for the tables added by migrations (were inline in CREATE TABLE).

ALTER TABLE ONLY public.reposts
    ADD CONSTRAINT reposts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reposts
    ADD CONSTRAINT reposts_original_fragment_id_fkey FOREIGN KEY (original_fragment_id) REFERENCES public.fragments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.push_tokens
    ADD CONSTRAINT push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_bans
    ADD CONSTRAINT community_bans_community_id_fkey FOREIGN KEY (community_id) REFERENCES public.communities(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_bans
    ADD CONSTRAINT community_bans_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.community_bans
    ADD CONSTRAINT community_bans_banned_by_fkey FOREIGN KEY (banned_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.moderation_audit_log
    ADD CONSTRAINT moderation_audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.age_verification_warnings
    ADD CONSTRAINT age_verification_warnings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.age_verification_warnings
    ADD CONSTRAINT age_verification_warnings_issued_by_fkey FOREIGN KEY (issued_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.profile_private
    ADD CONSTRAINT profile_private_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- ======================================================================
-- INDEXES
-- ======================================================================

CREATE INDEX idx_blocked_users_blocked ON public.blocked_users USING btree (blocked_id);

CREATE INDEX idx_blocked_users_blocker ON public.blocked_users USING btree (blocker_id);

CREATE INDEX idx_comment_edit_history_comment ON public.comment_edit_history USING btree (comment_id, edited_at DESC);

CREATE INDEX idx_comment_reactions_comment ON public.comment_reactions USING btree (comment_id);

CREATE INDEX idx_communities_created_by ON public.communities USING btree (created_by);

CREATE INDEX idx_communities_member_count ON public.communities USING btree (member_count DESC);

CREATE INDEX idx_communities_name ON public.communities USING btree (name);

CREATE INDEX idx_community_join_requests_community ON public.community_join_requests USING btree (community_id);

CREATE INDEX idx_community_join_requests_user ON public.community_join_requests USING btree (user_id);

CREATE INDEX idx_community_members_community ON public.community_members USING btree (community_id, role);

CREATE INDEX idx_community_members_feed ON public.community_members USING btree (user_id, show_in_feed) WHERE (show_in_feed = true);

CREATE INDEX idx_community_members_user ON public.community_members USING btree (user_id);

CREATE INDEX idx_conversation_participants_conv ON public.conversation_participants USING btree (conversation_id);

CREATE INDEX idx_conversation_participants_user ON public.conversation_participants USING btree (user_id, last_read_at);

CREATE INDEX idx_conversations_updated ON public.conversations USING btree (last_message_at DESC NULLS LAST);

CREATE INDEX idx_flag_appeals_status ON public.flag_appeals USING btree (status, created_at DESC) WHERE (status = ANY (ARRAY['pending'::text, 'reviewing'::text]));

CREATE INDEX idx_follows_follower ON public.follows USING btree (follower_id, created_at DESC);

CREATE INDEX idx_follows_following ON public.follows USING btree (following_id, created_at DESC);

CREATE INDEX idx_fragment_comments_fragment ON public.fragment_comments USING btree (fragment_id, created_at DESC) WHERE (deleted_at IS NULL);

CREATE INDEX idx_fragment_comments_parent ON public.fragment_comments USING btree (parent_id, created_at DESC) WHERE ((parent_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX idx_fragment_comments_user ON public.fragment_comments USING btree (user_id, created_at DESC) WHERE (deleted_at IS NULL);

CREATE INDEX idx_fragment_flags_fragment ON public.fragment_flags USING btree (fragment_id, created_at DESC);

CREATE INDEX idx_fragment_flags_reporter ON public.fragment_flags USING btree (reporter_id, created_at DESC);

CREATE INDEX idx_fragment_reactions_fragment ON public.fragment_reactions USING btree (fragment_id, type);

CREATE INDEX idx_fragment_reactions_user ON public.fragment_reactions USING btree (user_id, created_at DESC);

CREATE INDEX idx_fragment_resolutions_assigned ON public.fragment_flag_resolutions USING btree (resolved_by, created_at DESC) WHERE (resolved_by IS NOT NULL);

CREATE INDEX idx_fragment_resolutions_status ON public.fragment_flag_resolutions USING btree (status, priority, created_at DESC) WHERE (status = ANY (ARRAY['pending'::text, 'under_review'::text, 'appealed'::text]));

CREATE INDEX idx_fragments_community ON public.fragments USING btree (community_id, created_at DESC) WHERE ((deleted_at IS NULL) AND (is_draft = false));

CREATE INDEX idx_fragments_community_published ON public.fragments USING btree (community_id, published_at DESC) WHERE ((deleted_at IS NULL) AND (is_draft = false) AND (community_id IS NOT NULL));

CREATE INDEX idx_fragments_created ON public.fragments USING btree (created_at DESC) WHERE ((deleted_at IS NULL) AND (is_draft = false));

CREATE INDEX idx_fragments_drafts ON public.fragments USING btree (user_id, created_at DESC) WHERE ((is_draft = true) AND (deleted_at IS NULL));

CREATE INDEX idx_fragments_nsfw ON public.fragments USING btree (is_nsfw, published_at DESC) WHERE ((is_nsfw = true) AND (deleted_at IS NULL) AND (is_draft = false));

CREATE INDEX idx_fragments_published ON public.fragments USING btree (published_at DESC) WHERE ((deleted_at IS NULL) AND (is_draft = false) AND (published_at IS NOT NULL));

CREATE INDEX idx_fragments_tags_fragment ON public.fragments_tags USING btree (fragment_id);

CREATE INDEX idx_fragments_tags_tag ON public.fragments_tags USING btree (tag_id);

CREATE INDEX idx_fragments_user ON public.fragments USING btree (user_id, created_at DESC) WHERE (deleted_at IS NULL);

CREATE INDEX idx_images_moderation_assigned ON public.images_moderation USING btree (assigned_to) WHERE (assigned_to IS NOT NULL);

CREATE INDEX idx_images_moderation_status ON public.images_moderation USING btree (status) WHERE (status = 'pending'::text);

CREATE INDEX idx_messages_conversation ON public.messages USING btree (conversation_id, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_messages_sender ON public.messages USING btree (sender_id, created_at DESC) WHERE (is_deleted = false);

CREATE INDEX idx_mod_history_action_type ON public.moderation_history USING btree (action_type, created_at DESC);

CREATE INDEX idx_mod_history_fragment ON public.moderation_history USING btree (fragment_id, created_at DESC) WHERE (fragment_id IS NOT NULL);

CREATE INDEX idx_mod_history_moderator ON public.moderation_history USING btree (moderator_id, created_at DESC);

CREATE INDEX idx_mod_history_user ON public.moderation_history USING btree (user_id, created_at DESC) WHERE (user_id IS NOT NULL);

CREATE INDEX idx_muted_conversations_user ON public.muted_conversations USING btree (user_id);

CREATE INDEX idx_muted_users_muted ON public.muted_users USING btree (muted_id);

CREATE INDEX idx_muted_users_muter ON public.muted_users USING btree (muter_id);

CREATE INDEX idx_notifications_expired ON public.notifications USING btree (expires_at);

CREATE INDEX idx_notifications_user_all ON public.notifications USING btree (user_id, created_at DESC);

CREATE INDEX idx_notifications_user_unread ON public.notifications USING btree (user_id, created_at DESC) WHERE (read = false);

CREATE INDEX idx_posts_moderation_assigned ON public.posts_moderation USING btree (assigned_to) WHERE (assigned_to IS NOT NULL);

CREATE INDEX idx_posts_moderation_status ON public.posts_moderation USING btree (status) WHERE (status = 'pending'::text);

-- (idx_profile_photos_user_order from the dump was identical to this one and is dropped.)
CREATE INDEX idx_profile_photos_user ON public.profile_photos USING btree (user_id, display_order);

CREATE INDEX idx_profiles_account_status ON public.profiles USING btree (account_status) WHERE (account_status <> 'active'::text);

CREATE INDEX idx_profiles_moderation_assigned ON public.profiles_moderation USING btree (assigned_to) WHERE (assigned_to IS NOT NULL);

CREATE INDEX idx_profiles_moderation_status ON public.profiles_moderation USING btree (status) WHERE (status = 'pending'::text);

CREATE INDEX idx_profiles_moderator ON public.profiles USING btree (is_moderator) WHERE (is_moderator = true);

CREATE INDEX idx_profiles_moderator_admin ON public.profiles USING btree (is_moderator, is_admin) WHERE ((is_moderator = true) OR (is_admin = true));

CREATE INDEX idx_profiles_username ON public.profiles USING btree (username);

CREATE INDEX idx_report_appeals_status ON public.report_appeals USING btree (status, created_at DESC) WHERE (status = ANY (ARRAY['pending'::text, 'reviewing'::text]));

CREATE INDEX idx_saved_fragments_fragment ON public.saved_fragments USING btree (fragment_id);

CREATE INDEX idx_saved_fragments_user ON public.saved_fragments USING btree (user_id, created_at DESC);

CREATE INDEX idx_subscription_packages_active ON public.subscription_packages USING btree (is_active, display_order) WHERE (is_active = true);

CREATE INDEX idx_subscriptions_profile ON public.subscriptions USING btree (profile_id, status, current_period_end);

CREATE INDEX idx_subscriptions_status ON public.subscriptions USING btree (status, current_period_end) WHERE (status = 'active'::text);

CREATE UNIQUE INDEX idx_tags_tag_lower ON public.tags USING btree (lower(tag));

CREATE INDEX idx_tags_usage ON public.tags USING btree (usage_count DESC);

CREATE INDEX idx_user_reports_reporter ON public.user_reports USING btree (reporter_id, created_at DESC);

CREATE INDEX idx_user_reports_user ON public.user_reports USING btree (reported_user_id, created_at DESC);

CREATE INDEX idx_user_resolutions_assigned ON public.user_report_resolutions USING btree (resolved_by, created_at DESC) WHERE (resolved_by IS NOT NULL);

CREATE INDEX idx_user_resolutions_status ON public.user_report_resolutions USING btree (status, priority, created_at DESC) WHERE (status = ANY (ARRAY['pending'::text, 'under_review'::text, 'appealed'::text]));

-- 002 (only those not already in the dump by name or identical definition)

CREATE INDEX idx_fragments_user_published ON public.fragments USING btree (user_id, published_at DESC) WHERE ((is_draft = false) AND (deleted_at IS NULL));

CREATE INDEX idx_fragments_published_at ON public.fragments USING btree (published_at DESC) WHERE ((is_draft = false) AND (deleted_at IS NULL));

CREATE INDEX idx_fragment_comments_fragment_created ON public.fragment_comments USING btree (fragment_id, created_at DESC);

CREATE INDEX idx_messages_conversation_created ON public.messages USING btree (conversation_id, created_at DESC);

CREATE INDEX idx_user_reports_reported_user ON public.user_reports USING btree (reported_user_id);

-- 004 (idx_subscriptions_status already exists in the dump, so 004's IF NOT EXISTS version was a no-op)

CREATE UNIQUE INDEX idx_profile_private_stripe_customer ON public.profile_private USING btree (stripe_customer_id) WHERE (stripe_customer_id IS NOT NULL);

CREATE INDEX idx_subscriptions_stripe_sub ON public.subscriptions USING btree (stripe_subscription_id) WHERE (stripe_subscription_id IS NOT NULL);

-- 005

CREATE INDEX idx_reposts_user ON public.reposts USING btree (user_id, created_at DESC);

CREATE INDEX idx_reposts_fragment ON public.reposts USING btree (original_fragment_id);

-- 007

CREATE INDEX idx_profiles_verified ON public.profiles USING btree (is_verified) WHERE (is_verified = true);

-- 008

CREATE INDEX idx_push_tokens_user ON public.push_tokens USING btree (user_id);

-- 009

CREATE INDEX idx_fragments_user_series ON public.fragments USING btree (user_id, series_slug, series_position) WHERE ((series_slug IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX idx_fragments_user_series_title ON public.fragments USING btree (user_id, series_title) WHERE (series_slug IS NOT NULL);

-- 010

CREATE UNIQUE INDEX tags_slug_key ON public.tags USING btree (slug);

CREATE INDEX idx_tags_sensitive ON public.tags USING btree (is_sensitive) WHERE (is_sensitive = true);

-- 011

CREATE INDEX idx_community_bans_user ON public.community_bans USING btree (user_id);

CREATE INDEX idx_community_bans_community ON public.community_bans USING btree (community_id);

-- 012

CREATE INDEX idx_fragments_visibility_published ON public.fragments USING btree (visibility, published_at DESC) WHERE ((is_draft = false) AND (deleted_at IS NULL));

-- 013

CREATE INDEX idx_audit_created ON public.moderation_audit_log USING btree (created_at DESC);

CREATE INDEX idx_audit_actor ON public.moderation_audit_log USING btree (actor_id, created_at DESC);

CREATE INDEX idx_audit_target ON public.moderation_audit_log USING btree (target_type, target_id);

CREATE INDEX idx_audit_action ON public.moderation_audit_log USING btree (action, created_at DESC);

-- 015

CREATE INDEX idx_conversations_pending ON public.conversations USING btree (is_accepted) WHERE (is_accepted = false);

-- 016

CREATE INDEX idx_posts_moderation_community ON public.posts_moderation USING btree (community_id, status);

CREATE INDEX idx_fragment_flags_community ON public.fragment_flags USING btree (community_id, created_at DESC);

-- 017

CREATE INDEX idx_age_warnings_user ON public.age_verification_warnings USING btree (user_id);

-- Fix A9: at most one open (unresolved) warning per user.
CREATE UNIQUE INDEX idx_age_warnings_open ON public.age_verification_warnings USING btree (user_id) WHERE (resolved_at IS NULL);

-- ======================================================================
-- FUNCTIONS
-- ======================================================================

CREATE FUNCTION public.check_photo_limit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
declare
  current_count int;
  max_allowed int;
  active_sub_id uuid;
begin
  select s.package_id into active_sub_id
  from subscriptions s
  where s.profile_id = new.user_id 
    and s.status = 'active'
    and s.current_period_end > now()
  order by s.current_period_end desc
  limit 1;
  select coalesce(sp.max_photos, 3) into max_allowed
  from subscription_packages sp
  where sp.id = active_sub_id
  union all
  select 3
  limit 1;
  select count(*) into current_count
  from profile_photos where user_id = new.user_id;
  if current_count >= max_allowed then
    raise exception 'Photo limit reached. Upgrade your subscription to add more photos.';
  end if;
  return new;
end;
$$;

-- Security definer: the reporter has no access to fragment_flag_resolutions
-- (or to other people's flags, which the count needs).
CREATE FUNCTION public.manage_fragment_flag_resolution() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
declare
  flag_count_var int;
begin
  -- Count total flags for this fragment
  select count(*) into flag_count_var
  from fragment_flags
  where fragment_id = new.fragment_id;
  -- Insert or update resolution
  insert into fragment_flag_resolutions (fragment_id, flag_count, status)
  values (new.fragment_id, flag_count_var, 'pending')
  on conflict (fragment_id) 
  do update set 
    flag_count = flag_count_var,
    updated_at = now();
  return new;
end;
$$;

-- Security definer for the same reason as manage_fragment_flag_resolution.
CREATE FUNCTION public.manage_user_report_resolution() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
declare
  report_count_var int;
begin
  -- Count total reports for this user
  select count(*) into report_count_var
  from user_reports
  where reported_user_id = new.reported_user_id;
  -- Insert or update resolution
  insert into user_report_resolutions (reported_user_id, report_count, status)
  values (new.reported_user_id, report_count_var, 'pending')
  on conflict (reported_user_id) 
  do update set 
    report_count = report_count_var,
    updated_at = now();
  return new;
end;
$$;

CREATE FUNCTION public.set_published_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  -- If changing from draft to published, set published_at
  if old.is_draft = true and new.is_draft = false and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

-- Security definer: comment_edit_history has no user INSERT policy, so history
-- rows can only come from this trigger.
CREATE FUNCTION public.track_comment_edit() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
begin
  if (old.content != new.content) then
    insert into comment_edit_history (comment_id, previous_content)
    values (old.id, old.content);
    new.is_edited := true;
  end if;
  return new;
end;
$$;

-- Security definer: ordinary members cannot UPDATE communities, so without it
-- the count silently never changes when they join or leave.
CREATE FUNCTION public.update_community_member_count()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE communities
    SET member_count = COALESCE(member_count, 0) + 1
    WHERE id = NEW.community_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE communities
    SET member_count = GREATEST(COALESCE(member_count, 0) - 1, 0)
    WHERE id = OLD.community_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION public.update_conversation_on_message() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  update conversations 
  set 
    last_message_at = new.created_at,
    last_message_preview = case
      when new.message_type = 'text' then left(new.content, 100)
      when new.message_type = 'image' then '📷 Image'
      when new.message_type = 'gif' then 'GIF'
      when new.message_type = 'voice' then '🎤 Voice message'
      when new.message_type = 'file' then '📎 File'
      else 'Message'
    end
  where id = new.conversation_id;
  return new;
end;
$$;

-- Security definer: the appellant cannot update resolutions. The appeal INSERT
-- policy only lets them appeal their own resolution.
CREATE FUNCTION public.update_resolution_on_appeal() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
begin
  update fragment_flag_resolutions
  set status = 'appealed', updated_at = now()
  where id = new.resolution_id;
  return new;
end;
$$;

-- Security definer: tags has no user UPDATE policy.
CREATE FUNCTION public.update_tag_usage_count() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
begin
  if (TG_OP = 'INSERT') then
    update tags 
    set usage_count = usage_count + 1 
    where id = new.tag_id;
  elsif (TG_OP = 'DELETE') then
    update tags 
    set usage_count = usage_count - 1 
    where id = old.tag_id;
  end if;
  return null;
end;
$$;

CREATE FUNCTION public.update_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at := now();
  return new;
end;
$$;

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Security definer for the same reason as update_resolution_on_appeal.
CREATE FUNCTION public.update_user_resolution_on_appeal() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
begin
  update user_report_resolutions
  set status = 'appealed', updated_at = now()
  where id = new.resolution_id;
  return new;
end;
$$;

CREATE FUNCTION public.check_message_not_blocked()
RETURNS TRIGGER AS $$
DECLARE
  blocked_count integer;
BEGIN
  SELECT COUNT(*) INTO blocked_count
  FROM conversation_participants cp
  WHERE cp.conversation_id = NEW.conversation_id
    AND cp.user_id <> NEW.sender_id
    AND (
      EXISTS (
        SELECT 1 FROM blocked_users b
        WHERE b.blocker_id = NEW.sender_id AND b.blocked_id = cp.user_id
      )
      OR EXISTS (
        SELECT 1 FROM blocked_users b
        WHERE b.blocker_id = cp.user_id AND b.blocked_id = NEW.sender_id
      )
    );

  IF blocked_count > 0 THEN
    RAISE EXCEPTION 'Message blocked: sender and recipient have a block in effect';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE FUNCTION public.copy_community_to_report() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Fixed vs migration 016: read the post id via to_jsonb(NEW) so the same function
  -- works on posts_moderation (post_id) and fragment_flags (fragment_id).
  IF NEW.community_id IS NULL THEN
    SELECT f.community_id INTO NEW.community_id
    FROM public.fragments f
    WHERE f.id = COALESCE(
      (to_jsonb(NEW) ->> 'post_id')::uuid,
      (to_jsonb(NEW) ->> 'fragment_id')::uuid
    );
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------
-- Security helpers used by RLS policies. They are security definer so a
-- policy on table X can ask about X (or a table whose policies ask about X)
-- without Postgres reporting infinite recursion.
-- ----------------------------------------------------------------------

CREATE FUNCTION public.is_site_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true
  );
$$;

CREATE FUNCTION public.is_site_staff() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND (is_admin = true OR is_moderator = true)
  );
$$;

CREATE FUNCTION public.is_conversation_participant(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversation_participants
    WHERE conversation_id = p_conversation_id AND user_id = auth.uid()
  );
$$;

CREATE FUNCTION public.is_conversation_initiator(p_conversation_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM conversations
    WHERE id = p_conversation_id AND initiated_by = auth.uid()
  );
$$;

-- Fix A5: other users' settings are private; this exposes only the one value
-- the DM permission check needs. Defaults to 'followers'.
CREATE FUNCTION public.get_allow_messages(p_user_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT COALESCE(
    (SELECT settings ->> 'allow_messages' FROM profile_private WHERE user_id = p_user_id),
    'followers'
  );
$$;

-- Fix A11: message requests. For user requests (anon/authenticated):
--   * INSERT: a 1:1 conversation always starts as a request (is_accepted false);
--     initiated_by must be the caller (also enforced by the INSERT policy).
--   * UPDATE: initiated_by cannot change; is_accepted can only be set to true by
--     a participant who is not the initiator.
-- The service role and definer functions (current_user not anon/authenticated)
-- are not restricted. SECURITY INVOKER.
CREATE FUNCTION public.guard_conversation_acceptance() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT COALESCE(NEW.is_group, false) THEN
      NEW.is_accepted := false;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.initiated_by IS DISTINCT FROM OLD.initiated_by THEN
    RAISE EXCEPTION 'initiated_by cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.is_accepted AND NOT OLD.is_accepted THEN
    IF auth.uid() IS NULL
       OR OLD.initiated_by IS NOT DISTINCT FROM auth.uid()
       OR NOT public.is_conversation_participant(OLD.id) THEN
      RAISE EXCEPTION 'Only the recipient can accept a message request'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Fix A11: auto-accept a 1:1 request when the recipient already follows the
-- initiator (the rule createConversation used to apply client-side). Runs when
-- the recipient's participant row is added. SECURITY DEFINER so it can update
-- the conversation; the guard above lets definer updates through.
CREATE FUNCTION public.auto_accept_conversation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public
    AS $$
BEGIN
  UPDATE conversations c
  SET is_accepted = true
  WHERE c.id = NEW.conversation_id
    AND c.is_accepted = false
    AND COALESCE(c.is_group, false) = false
    AND c.initiated_by IS NOT NULL
    AND c.initiated_by <> NEW.user_id
    AND EXISTS (
      SELECT 1 FROM follows f
      WHERE f.follower_id = NEW.user_id AND f.following_id = c.initiated_by
    );
  RETURN NEW;
END;
$$;

-- Fix A12: suspend/ban/reactivate with an audit row, atomically. Service role
-- only: the app checks staff permission, then calls this with the staff user's
-- id as p_actor_id. Raises (and writes nothing) if the target does not exist.
CREATE FUNCTION public.set_account_status(
    p_actor_id uuid,
    p_target_id uuid,
    p_status text,
    p_reason text DEFAULT NULL,
    p_action text DEFAULT NULL,
    p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF p_status NOT IN ('active', 'suspended', 'banned') THEN
    RAISE EXCEPTION 'Invalid account status %', p_status USING ERRCODE = '22023';
  END IF;

  UPDATE profiles SET account_status = p_status WHERE id = p_target_id;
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
  );
END;
$$;

-- The caller's role in a community ('member' | 'moderator' | 'admin'), or NULL.
CREATE FUNCTION public.community_role(p_community_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT role FROM community_members
  WHERE community_id = p_community_id AND user_id = auth.uid();
$$;

CREATE FUNCTION public.is_community_creator(p_community_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = public
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM communities
    WHERE id = p_community_id AND created_by = auth.uid()
  );
$$;

-- Fix A1: users may edit their own profile row, but only the service role (or a
-- direct postgres connection) or a site admin may set the privileged columns.
-- current_user is 'anon'/'authenticated' for PostgREST user requests and
-- 'service_role' for the service key. This function must stay SECURITY INVOKER.
CREATE FUNCTION public.guard_profile_privileged_columns() RETURNS trigger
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
       OR COALESCE(NEW.account_status, 'active') <> 'active' THEN
      RAISE EXCEPTION 'Not allowed to set privileged profile fields'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.is_admin IS DISTINCT FROM OLD.is_admin
     OR NEW.is_moderator IS DISTINCT FROM OLD.is_moderator
     OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
    RAISE EXCEPTION 'Not allowed to change privileged profile fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- Fix A5 / minimum age: date of birth lives in profile_private. Users may set it
-- once; after that only the service role or a site admin can change it. Users
-- under 21 cannot store a date of birth. stripe_customer_id is service role only
-- (users can read it, never set it). SECURITY INVOKER (see above).
CREATE FUNCTION public.guard_profile_private() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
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

-- "Users ack own age warnings" lets the warned user UPDATE their row; this keeps
-- them to acknowledged_at, so they cannot resolve their own warning.
CREATE FUNCTION public.guard_age_warning_ack() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR public.is_site_staff() THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.issued_by IS DISTINCT FROM OLD.issued_by
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
     OR NEW.resolved_at IS DISTINCT FROM OLD.resolved_at
     OR NEW.resolution IS DISTINCT FROM OLD.resolution THEN
    RAISE EXCEPTION 'You can only acknowledge an age warning'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- Fix A8: the only way for a user session to create a notification. The actor is
-- always auth.uid(), and each type needs evidence that the event really happened.
-- Returns the new notification id, or NULL for a self-notification (skipped).
CREATE FUNCTION public.create_notification(
    p_user_id uuid,
    p_type text,
    p_fragment_id uuid DEFAULT NULL,
    p_comment_id uuid DEFAULT NULL,
    p_conversation_id uuid DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_ok boolean := false;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL OR p_user_id = v_actor THEN
    RETURN NULL;
  END IF;

  CASE p_type
    WHEN 'follow' THEN
      v_ok := EXISTS (
        SELECT 1 FROM follows
        WHERE follower_id = v_actor AND following_id = p_user_id
      );
    WHEN 'like', 'reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_reactions r
        JOIN fragments f ON f.id = r.fragment_id
        WHERE r.fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND f.user_id = p_user_id
      );
    WHEN 'repost' THEN
      v_ok := EXISTS (
        SELECT 1 FROM reposts r
        JOIN fragments f ON f.id = r.original_fragment_id
        WHERE r.original_fragment_id = p_fragment_id
          AND r.user_id = v_actor
          AND f.user_id = p_user_id
      );
    WHEN 'comment' THEN
      v_ok := EXISTS (
        SELECT 1 FROM fragment_comments c
        JOIN fragments f ON f.id = c.fragment_id
        LEFT JOIN fragment_comments parent ON parent.id = c.parent_id
        WHERE c.id = p_comment_id
          AND c.user_id = v_actor
          AND c.fragment_id = p_fragment_id
          AND (f.user_id = p_user_id OR parent.user_id = p_user_id)
      );
    WHEN 'comment_reaction' THEN
      v_ok := EXISTS (
        SELECT 1 FROM comment_reactions r
        JOIN fragment_comments c ON c.id = r.comment_id
        WHERE r.comment_id = p_comment_id
          AND r.user_id = v_actor
          AND c.user_id = p_user_id
          AND (p_fragment_id IS NULL OR c.fragment_id = p_fragment_id)
      );
    WHEN 'mention' THEN
      v_ok := EXISTS (SELECT 1 FROM fragments WHERE id = p_fragment_id AND user_id = v_actor)
           OR EXISTS (SELECT 1 FROM fragment_comments WHERE id = p_comment_id AND user_id = v_actor);
    WHEN 'message' THEN
      v_ok := public.is_conversation_participant(p_conversation_id)
          AND EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = p_conversation_id AND user_id = p_user_id
          );
    WHEN 'community_join_approved', 'community_join_rejected' THEN
      -- Must be sent while the join request still exists (before it is deleted).
      v_ok := EXISTS (
        SELECT 1 FROM community_join_requests jr
        JOIN community_members m ON m.community_id = jr.community_id
        WHERE jr.user_id = p_user_id
          AND m.user_id = v_actor
          AND m.role IN ('admin', 'moderator')
      );
    WHEN 'age_warning', 'appeal_approved', 'appeal_rejected', 'moderation_action' THEN
      v_ok := public.is_site_staff();
    ELSE
      v_ok := false;
  END CASE;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'Not allowed to create a % notification for this user', p_type
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO notifications (user_id, actor_id, type, fragment_id, comment_id, conversation_id)
  VALUES (p_user_id, v_actor, p_type, p_fragment_id, p_comment_id, p_conversation_id)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ======================================================================
-- TRIGGERS
-- ======================================================================

CREATE TRIGGER auto_manage_fragment_resolution AFTER INSERT ON public.fragment_flags FOR EACH ROW EXECUTE FUNCTION public.manage_fragment_flag_resolution();

CREATE TRIGGER auto_manage_user_resolution AFTER INSERT ON public.user_reports FOR EACH ROW EXECUTE FUNCTION public.manage_user_report_resolution();

CREATE TRIGGER auto_set_published_at BEFORE UPDATE OF is_draft ON public.fragments FOR EACH ROW EXECUTE FUNCTION public.set_published_at();

CREATE TRIGGER enforce_photo_limit BEFORE INSERT ON public.profile_photos FOR EACH ROW EXECUTE FUNCTION public.check_photo_limit();

CREATE TRIGGER save_comment_edit_history BEFORE UPDATE OF content ON public.fragment_comments FOR EACH ROW WHEN ((old.content IS DISTINCT FROM new.content)) EXECUTE FUNCTION public.track_comment_edit();

CREATE TRIGGER set_resolution_appealed AFTER INSERT ON public.flag_appeals FOR EACH ROW EXECUTE FUNCTION public.update_resolution_on_appeal();

CREATE TRIGGER set_user_resolution_appealed AFTER INSERT ON public.report_appeals FOR EACH ROW EXECUTE FUNCTION public.update_user_resolution_on_appeal();

CREATE TRIGGER update_communities_timestamp BEFORE UPDATE ON public.communities FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_community_count AFTER INSERT OR DELETE ON public.community_members FOR EACH ROW EXECUTE FUNCTION public.update_community_member_count();

CREATE TRIGGER update_conversation_timestamp AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.update_conversation_on_message();

CREATE TRIGGER update_conversations_timestamp BEFORE UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_fragment_comments_timestamp BEFORE UPDATE ON public.fragment_comments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_fragments_timestamp BEFORE UPDATE ON public.fragments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_images_moderation_updated_at BEFORE UPDATE ON public.images_moderation FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_messages_timestamp BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_posts_moderation_updated_at BEFORE UPDATE ON public.posts_moderation FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_profile_photos_updated_at BEFORE UPDATE ON public.profile_photos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_profiles_moderation_updated_at BEFORE UPDATE ON public.profiles_moderation FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_profiles_timestamp BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_subscription_packages_timestamp BEFORE UPDATE ON public.subscription_packages FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_subscriptions_timestamp BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_tag_count AFTER INSERT OR DELETE ON public.fragments_tags FOR EACH ROW EXECUTE FUNCTION public.update_tag_usage_count();

-- 014

CREATE TRIGGER trg_message_block_guard BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.check_message_not_blocked();

-- 016

CREATE TRIGGER trg_posts_moderation_community BEFORE INSERT ON public.posts_moderation FOR EACH ROW EXECUTE FUNCTION public.copy_community_to_report();

CREATE TRIGGER trg_fragment_flags_community BEFORE INSERT ON public.fragment_flags FOR EACH ROW EXECUTE FUNCTION public.copy_community_to_report();

-- Security fixes

CREATE TRIGGER trg_profiles_guard_privileged BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_columns();

CREATE TRIGGER trg_profile_private_guard BEFORE INSERT OR UPDATE ON public.profile_private FOR EACH ROW EXECUTE FUNCTION public.guard_profile_private();

CREATE TRIGGER trg_conversations_acceptance_guard BEFORE INSERT OR UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_acceptance();

CREATE TRIGGER trg_conversation_participants_auto_accept AFTER INSERT ON public.conversation_participants FOR EACH ROW EXECUTE FUNCTION public.auto_accept_conversation();

CREATE TRIGGER trg_age_warning_ack_guard BEFORE UPDATE ON public.age_verification_warnings FOR EACH ROW EXECUTE FUNCTION public.guard_age_warning_ack();

-- ======================================================================
-- ROW LEVEL SECURITY
-- ======================================================================

ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.comment_edit_history ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.comment_reactions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.community_join_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.flag_appeals ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragment_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragment_flag_resolutions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragment_flags ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragment_reaction_types ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragment_reactions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fragments_tags ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.images_moderation ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.moderation_history ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.muted_conversations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.muted_users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.posts_moderation ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profile_photos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles_moderation ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.report_appeals ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.saved_fragments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_packages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_report_resolutions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.post_themes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reposts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.community_bans ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.moderation_audit_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.age_verification_warnings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profile_private ENABLE ROW LEVEL SECURITY;

-- ======================================================================
-- POLICIES: 001 (Phase 1 RLS)
-- ======================================================================

CREATE POLICY "Anyone can read profiles"
  ON profiles FOR SELECT
  USING (true);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Fix A6: respects drafts, soft-deletion, scheduled (future) published_at and
-- visibility. 'ghost' posts are readable by anyone with the link (feeds filter
-- them out in the app). Authors always see their own; site staff see any
-- non-draft post so they can moderate it.
CREATE POLICY "Read fragments the viewer is allowed to see"
  ON fragments FOR SELECT
  USING (
    user_id = auth.uid()
    OR (is_draft = false AND (SELECT public.is_site_staff()))
    OR (
      is_draft = false
      AND deleted_at IS NULL
      AND (published_at IS NULL OR published_at <= now())
      AND (
        visibility IN ('public', 'ghost')
        OR (
          visibility = 'followers'
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id
          )
        )
        OR (
          visibility = 'mutuals'
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = fragments.user_id
          )
          AND EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = fragments.user_id AND f.following_id = auth.uid()
          )
        )
      )
    )
  );

CREATE POLICY "Users can insert own fragments"
  ON fragments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own fragments"
  ON fragments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own fragments"
  ON fragments FOR DELETE
  USING (auth.uid() = user_id);

-- Fix A7: soft-deleted comments are hidden. The author still sees their own (so a
-- soft-delete UPDATE passes the SELECT check on the new row), as do site staff.
CREATE POLICY "Anyone can read non-deleted comments"
  ON fragment_comments FOR SELECT
  USING (
    deleted_at IS NULL
    OR user_id = auth.uid()
    OR (SELECT public.is_site_staff())
  );

CREATE POLICY "Authenticated users can insert comments"
  ON fragment_comments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own comments"
  ON fragment_comments FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Anyone can read reactions"
  ON fragment_reactions FOR SELECT
  USING (true);

CREATE POLICY "Users can insert own reactions"
  ON fragment_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own reactions"
  ON fragment_reactions FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Anyone can read reaction types"
  ON fragment_reaction_types FOR SELECT
  USING (true);

CREATE POLICY "Anyone can read fragment tags"
  ON fragments_tags FOR SELECT
  USING (true);

CREATE POLICY "Users can insert tags for own fragments"
  ON fragments_tags FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete tags for own fragments"
  ON fragments_tags FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid()
    )
  );

CREATE POLICY "Anyone can read tags"
  ON tags FOR SELECT
  USING (true);

CREATE POLICY "Anyone can read follows"
  ON follows FOR SELECT
  USING (true);

CREATE POLICY "Users can insert own follows"
  ON follows FOR INSERT
  WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users can delete own follows"
  ON follows FOR DELETE
  USING (auth.uid() = follower_id);

CREATE POLICY "Users can read own blocks"
  ON blocked_users FOR SELECT
  USING (auth.uid() = blocker_id);

CREATE POLICY "Users can insert own blocks"
  ON blocked_users FOR INSERT
  WITH CHECK (auth.uid() = blocker_id);

CREATE POLICY "Users can delete own blocks"
  ON blocked_users FOR DELETE
  USING (auth.uid() = blocker_id);

CREATE POLICY "Users can read own mutes"
  ON muted_users FOR SELECT
  USING (auth.uid() = muter_id);

CREATE POLICY "Users can insert own mutes"
  ON muted_users FOR INSERT
  WITH CHECK (auth.uid() = muter_id);

CREATE POLICY "Users can delete own mutes"
  ON muted_users FOR DELETE
  USING (auth.uid() = muter_id);

-- The initiator can also read the conversation, so createConversation's
-- insert(...).select("id") works before the participant rows exist.
CREATE POLICY "Participants can read conversations"
  ON conversations FOR SELECT
  USING (
    public.is_conversation_participant(id)
    OR initiated_by = auth.uid()
  );

CREATE POLICY "Authenticated users can create conversations"
  ON conversations FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND initiated_by = auth.uid());

CREATE POLICY "Participants can update conversations"
  ON conversations FOR UPDATE
  USING (public.is_conversation_participant(id));

-- Fix A3: the old policy compared cp.conversation_id with itself (always true), so
-- everyone could read every participant row.
CREATE POLICY "Participants can read conversation participants"
  ON conversation_participants FOR SELECT
  USING (public.is_conversation_participant(conversation_id));

-- Fix A3: only the conversation's initiator adds participants (themselves and the
-- other party). Nobody can add themselves to someone else's conversation.
CREATE POLICY "Conversation initiator can add participants"
  ON conversation_participants FOR INSERT
  WITH CHECK (public.is_conversation_initiator(conversation_id));

CREATE POLICY "Users can remove themselves from conversations"
  ON conversation_participants FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Participants can read messages"
  ON messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants
      WHERE conversation_participants.conversation_id = messages.conversation_id
        AND conversation_participants.user_id = auth.uid()
    )
  );

CREATE POLICY "Participants can insert messages"
  ON messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1 FROM conversation_participants
      WHERE conversation_participants.conversation_id = messages.conversation_id
        AND conversation_participants.user_id = auth.uid()
    )
  );

CREATE POLICY "Participants can read message reactions"
  ON message_reactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM messages
      JOIN conversation_participants ON conversation_participants.conversation_id = messages.conversation_id
      WHERE messages.id = message_reactions.message_id
        AND conversation_participants.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own message reactions"
  ON message_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own message reactions"
  ON message_reactions FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can read own muted conversations"
  ON muted_conversations FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own muted conversations"
  ON muted_conversations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own muted conversations"
  ON muted_conversations FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can read own notifications"
  ON notifications FOR SELECT
  USING (auth.uid() = user_id);

-- Fix A8: no INSERT policy for users. Notifications come from
-- public.create_notification() (security definer) or the service role.

CREATE POLICY "Users can update own notifications"
  ON notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Anyone can read communities"
  ON communities FOR SELECT
  USING (true);

-- ('owner' is not a valid community role; the creator is tracked by created_by.)
CREATE POLICY "Admins can update communities"
  ON communities FOR UPDATE
  USING (
    public.community_role(communities.id) = 'admin'
    OR created_by = auth.uid()
  );

CREATE POLICY "Authenticated users can create communities"
  ON communities FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

CREATE POLICY "Anyone can read community members"
  ON community_members FOR SELECT
  USING (true);

-- Joining:
--   * anyone (not banned) can join an 'open' community as a plain member;
--   * the creator can add themselves as admin of their own community;
--   * a community admin/moderator can add a user who has a join request there.
-- This also closes the old hole where anyone could insert themselves as 'admin'
-- of any community.
CREATE POLICY "Users can join communities"
  ON community_members FOR INSERT
  WITH CHECK (
    (
      user_id = auth.uid()
      AND role = 'member'
      AND EXISTS (
        SELECT 1 FROM communities c
        WHERE c.id = community_members.community_id AND c.join_type = 'open'
      )
      AND NOT EXISTS (
        SELECT 1 FROM community_bans b
        WHERE b.community_id = community_members.community_id
          AND b.user_id = community_members.user_id
          AND (b.expires_at IS NULL OR b.expires_at > now())
      )
    )
    OR (
      user_id = auth.uid()
      AND role = 'admin'
      AND public.is_community_creator(community_id)
    )
    OR (
      role = 'member'
      AND public.community_role(community_id) IN ('admin', 'moderator')
      AND EXISTS (
        SELECT 1 FROM community_join_requests jr
        WHERE jr.community_id = community_members.community_id
          AND jr.user_id = community_members.user_id
      )
    )
  );

-- Fix A4: the old policies compared cm.community_id with itself (always true), so
-- an admin of any community could manage members of every community.
CREATE POLICY "Users can leave communities or admins can remove"
  ON community_members FOR DELETE
  USING (
    auth.uid() = user_id
    OR public.community_role(community_id) IN ('admin', 'moderator')
    OR public.is_community_creator(community_id)
  );

CREATE POLICY "Admins can update member roles"
  ON community_members FOR UPDATE
  USING (
    public.community_role(community_id) = 'admin'
    OR public.is_community_creator(community_id)
  )
  WITH CHECK (
    public.community_role(community_id) = 'admin'
    OR public.is_community_creator(community_id)
  );

CREATE POLICY "Admins and requesters can read join requests"
  ON community_join_requests FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.community_role(community_id) IN ('admin', 'moderator')
  );

CREATE POLICY "Users can create join requests"
  ON community_join_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can update join requests"
  ON community_join_requests FOR UPDATE
  USING (public.community_role(community_id) IN ('admin', 'moderator'));

CREATE POLICY "Users can delete own join requests"
  ON community_join_requests FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Moderators can read all flags"
  ON fragment_flags FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Authenticated users can create flags"
  ON fragment_flags FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);

CREATE POLICY "Moderators can read flag resolutions"
  ON fragment_flag_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- The appeal page and submitFlagAppeal read the user's own resolution.
CREATE POLICY "Authors can read resolutions of their fragments"
  ON fragment_flag_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM fragments f
      WHERE f.id = fragment_flag_resolutions.fragment_id AND f.user_id = auth.uid()
    )
  );

CREATE POLICY "Moderators can insert flag resolutions"
  ON fragment_flag_resolutions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can update flag resolutions"
  ON fragment_flag_resolutions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can read user reports"
  ON user_reports FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Authenticated users can create user reports"
  ON user_reports FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);

CREATE POLICY "Moderators can read report resolutions"
  ON user_report_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- The appeal page and submitReportAppeal read the user's own resolution.
CREATE POLICY "Reported users can read their own resolution"
  ON user_report_resolutions FOR SELECT
  USING (reported_user_id = auth.uid());

CREATE POLICY "Moderators can insert report resolutions"
  ON user_report_resolutions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Users can read own appeals, mods can read all"
  ON flag_appeals FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- Only the author of the flagged fragment can appeal its resolution (the appeal
-- trigger flips the resolution to 'appealed' with definer rights).
CREATE POLICY "Users can create own appeals"
  ON flag_appeals FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM fragment_flag_resolutions r
      JOIN fragments f ON f.id = r.fragment_id
      WHERE r.id = flag_appeals.resolution_id AND f.user_id = auth.uid()
    )
  );

CREATE POLICY "Moderators can update appeals"
  ON flag_appeals FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Users can read own report appeals, mods can read all"
  ON report_appeals FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- Only the reported user can appeal their own resolution.
CREATE POLICY "Users can create own report appeals"
  ON report_appeals FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM user_report_resolutions r
      WHERE r.id = report_appeals.resolution_id AND r.reported_user_id = auth.uid()
    )
  );

CREATE POLICY "Moderators can update report appeals"
  ON report_appeals FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can read moderation history"
  ON moderation_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can insert moderation history"
  ON moderation_history FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can read images moderation"
  ON images_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can update images moderation"
  ON images_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can read posts moderation"
  ON posts_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can update posts moderation"
  ON posts_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can read profiles moderation"
  ON profiles_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Moderators can update profiles moderation"
  ON profiles_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

CREATE POLICY "Anyone can read comment edit history"
  ON comment_edit_history FOR SELECT
  USING (true);

-- No user INSERT policy: history rows come only from the track_comment_edit trigger
-- (security definer). The old policy let anyone forge history for any comment.

CREATE POLICY "Anyone can read comment reactions"
  ON comment_reactions FOR SELECT
  USING (true);

CREATE POLICY "Users can insert own comment reactions"
  ON comment_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own comment reactions"
  ON comment_reactions FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can read own saved fragments"
  ON saved_fragments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own saved fragments"
  ON saved_fragments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own saved fragments"
  ON saved_fragments FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Anyone can read profile photos"
  ON profile_photos FOR SELECT
  USING (true);

CREATE POLICY "Users can insert own profile photos"
  ON profile_photos FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own profile photos"
  ON profile_photos FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Anyone can read subscription packages"
  ON subscription_packages FOR SELECT
  USING (true);

CREATE POLICY "Users can read own subscriptions"
  ON subscriptions FOR SELECT
  USING (auth.uid() = profile_id);

-- Fix A2: no INSERT/UPDATE/DELETE policies. Only the service role (Stripe
-- webhook) writes subscriptions; table privileges are revoked too (see GRANTS).

-- ======================================================================
-- POLICIES: kept from backup.sql (no equivalent in 001)
-- ======================================================================

CREATE POLICY "Anyone can report images" ON public.images_moderation FOR INSERT WITH CHECK ((auth.uid() IS NOT NULL));

CREATE POLICY "Anyone can report posts" ON public.posts_moderation FOR INSERT WITH CHECK ((auth.uid() IS NOT NULL));

CREATE POLICY "Anyone can report profiles" ON public.profiles_moderation FOR INSERT WITH CHECK ((auth.uid() IS NOT NULL));

CREATE POLICY "Community admins can delete" ON public.communities FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.community_members
  WHERE ((community_members.community_id = communities.id) AND (community_members.user_id = auth.uid()) AND (community_members.role = 'admin'::text)))));

CREATE POLICY "Community admins can delete join requests" ON public.community_join_requests FOR DELETE USING ((public.community_role(community_id) = ANY (ARRAY['admin'::text, 'moderator'::text])));

CREATE POLICY "Moderators can moderate comments" ON public.fragment_comments FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.is_moderator = true)))));

CREATE POLICY "Moderators can moderate fragments" ON public.fragments FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.is_moderator = true)))));

CREATE POLICY "Moderators can update report resolutions" ON public.user_report_resolutions FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.is_moderator = true)))));

CREATE POLICY "Users can update own comments" ON public.fragment_comments FOR UPDATE USING ((auth.uid() = user_id));

CREATE POLICY "Users can update own message reactions" ON public.message_reactions FOR UPDATE USING ((auth.uid() = user_id));

CREATE POLICY "Users can update own messages" ON public.messages FOR UPDATE USING ((auth.uid() = sender_id));

CREATE POLICY "Users can update own participant record" ON public.conversation_participants FOR UPDATE USING ((auth.uid() = user_id));

CREATE POLICY "Users can update own photos" ON public.profile_photos FOR UPDATE USING ((auth.uid() = user_id));

CREATE POLICY "Users can view own flags" ON public.fragment_flags FOR SELECT USING ((auth.uid() = reporter_id));

CREATE POLICY "Users can view own reports" ON public.user_reports FOR SELECT USING ((auth.uid() = reporter_id));

-- ======================================================================
-- POLICIES: later migrations
-- ======================================================================

-- 005

CREATE POLICY "Anyone can view reposts"
  ON reposts FOR SELECT USING (true);

CREATE POLICY "Authenticated users can create reposts"
  ON reposts FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own reposts"
  ON reposts FOR DELETE USING (auth.uid() = user_id);

-- 006

CREATE POLICY "Anyone can view active themes"
  ON post_themes FOR SELECT USING (is_active = true);

-- 008

CREATE POLICY "Users can manage own push tokens"
  ON push_tokens FOR ALL USING (auth.uid() = user_id);

-- 011

CREATE POLICY "Mods can manage community bans"
  ON community_bans FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM community_members
      WHERE community_members.community_id = community_bans.community_id
        AND community_members.user_id = auth.uid()
        AND community_members.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Users can see their own bans"
  ON community_bans FOR SELECT
  USING (user_id = auth.uid());

-- 013

CREATE POLICY "Mods can read audit log"
  ON moderation_audit_log FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

CREATE POLICY "Authenticated mods can write audit rows"
  ON moderation_audit_log FOR INSERT
  WITH CHECK (
    actor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

-- 016

CREATE POLICY "Community mods can read posts_moderation for their community"
  ON posts_moderation FOR SELECT
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = posts_moderation.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can resolve posts_moderation for their community"
  ON posts_moderation FOR UPDATE
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = posts_moderation.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can read fragment_flags for their community"
  ON fragment_flags FOR SELECT
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = fragment_flags.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

CREATE POLICY "Community mods can delete fragment_flags for their community"
  ON fragment_flags FOR DELETE
  USING (
    community_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM community_members cm
      WHERE cm.community_id = fragment_flags.community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'moderator')
    )
  );

-- 017

CREATE POLICY "Users see own age warnings"
  ON age_verification_warnings FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users ack own age warnings"
  ON age_verification_warnings FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Mods read all age warnings"
  ON age_verification_warnings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

CREATE POLICY "Mods manage age warnings"
  ON age_verification_warnings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_admin = true OR profiles.is_moderator = true)
    )
  );

-- profile_private (fix A5): owner-only (date of birth, settings, Stripe customer
-- id). No DELETE; rows go with the profile.

CREATE POLICY "Users can read own private profile"
  ON profile_private FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own private profile"
  ON profile_private FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own private profile"
  ON profile_private FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ======================================================================
-- GRANTS (same pattern as the dump: anon, authenticated, service_role)
-- ======================================================================

GRANT ALL ON FUNCTION public.check_photo_limit() TO anon;
GRANT ALL ON FUNCTION public.check_photo_limit() TO authenticated;
GRANT ALL ON FUNCTION public.check_photo_limit() TO service_role;

GRANT ALL ON FUNCTION public.manage_fragment_flag_resolution() TO anon;
GRANT ALL ON FUNCTION public.manage_fragment_flag_resolution() TO authenticated;
GRANT ALL ON FUNCTION public.manage_fragment_flag_resolution() TO service_role;

GRANT ALL ON FUNCTION public.manage_user_report_resolution() TO anon;
GRANT ALL ON FUNCTION public.manage_user_report_resolution() TO authenticated;
GRANT ALL ON FUNCTION public.manage_user_report_resolution() TO service_role;

GRANT ALL ON FUNCTION public.set_published_at() TO anon;
GRANT ALL ON FUNCTION public.set_published_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_published_at() TO service_role;

GRANT ALL ON FUNCTION public.track_comment_edit() TO anon;
GRANT ALL ON FUNCTION public.track_comment_edit() TO authenticated;
GRANT ALL ON FUNCTION public.track_comment_edit() TO service_role;

GRANT ALL ON FUNCTION public.update_community_member_count() TO anon;
GRANT ALL ON FUNCTION public.update_community_member_count() TO authenticated;
GRANT ALL ON FUNCTION public.update_community_member_count() TO service_role;

GRANT ALL ON FUNCTION public.update_conversation_on_message() TO anon;
GRANT ALL ON FUNCTION public.update_conversation_on_message() TO authenticated;
GRANT ALL ON FUNCTION public.update_conversation_on_message() TO service_role;

GRANT ALL ON FUNCTION public.update_resolution_on_appeal() TO anon;
GRANT ALL ON FUNCTION public.update_resolution_on_appeal() TO authenticated;
GRANT ALL ON FUNCTION public.update_resolution_on_appeal() TO service_role;

GRANT ALL ON FUNCTION public.update_tag_usage_count() TO anon;
GRANT ALL ON FUNCTION public.update_tag_usage_count() TO authenticated;
GRANT ALL ON FUNCTION public.update_tag_usage_count() TO service_role;

GRANT ALL ON FUNCTION public.update_updated_at() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at() TO service_role;

GRANT ALL ON FUNCTION public.update_updated_at_column() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO service_role;

GRANT ALL ON FUNCTION public.update_user_resolution_on_appeal() TO anon;
GRANT ALL ON FUNCTION public.update_user_resolution_on_appeal() TO authenticated;
GRANT ALL ON FUNCTION public.update_user_resolution_on_appeal() TO service_role;

GRANT ALL ON TABLE public.blocked_users TO anon;
GRANT ALL ON TABLE public.blocked_users TO authenticated;
GRANT ALL ON TABLE public.blocked_users TO service_role;

GRANT ALL ON TABLE public.comment_edit_history TO anon;
GRANT ALL ON TABLE public.comment_edit_history TO authenticated;
GRANT ALL ON TABLE public.comment_edit_history TO service_role;

GRANT ALL ON TABLE public.comment_reactions TO anon;
GRANT ALL ON TABLE public.comment_reactions TO authenticated;
GRANT ALL ON TABLE public.comment_reactions TO service_role;

GRANT ALL ON TABLE public.communities TO anon;
GRANT ALL ON TABLE public.communities TO authenticated;
GRANT ALL ON TABLE public.communities TO service_role;

GRANT ALL ON TABLE public.community_join_requests TO anon;
GRANT ALL ON TABLE public.community_join_requests TO authenticated;
GRANT ALL ON TABLE public.community_join_requests TO service_role;

GRANT ALL ON TABLE public.community_members TO anon;
GRANT ALL ON TABLE public.community_members TO authenticated;
GRANT ALL ON TABLE public.community_members TO service_role;

GRANT ALL ON TABLE public.conversation_participants TO anon;
GRANT ALL ON TABLE public.conversation_participants TO authenticated;
GRANT ALL ON TABLE public.conversation_participants TO service_role;

GRANT ALL ON TABLE public.conversations TO anon;
GRANT ALL ON TABLE public.conversations TO authenticated;
GRANT ALL ON TABLE public.conversations TO service_role;

GRANT ALL ON TABLE public.flag_appeals TO anon;
GRANT ALL ON TABLE public.flag_appeals TO authenticated;
GRANT ALL ON TABLE public.flag_appeals TO service_role;

GRANT ALL ON TABLE public.follows TO anon;
GRANT ALL ON TABLE public.follows TO authenticated;
GRANT ALL ON TABLE public.follows TO service_role;

GRANT ALL ON TABLE public.fragment_comments TO anon;
GRANT ALL ON TABLE public.fragment_comments TO authenticated;
GRANT ALL ON TABLE public.fragment_comments TO service_role;

GRANT ALL ON TABLE public.fragment_flag_resolutions TO anon;
GRANT ALL ON TABLE public.fragment_flag_resolutions TO authenticated;
GRANT ALL ON TABLE public.fragment_flag_resolutions TO service_role;

GRANT ALL ON TABLE public.fragment_flags TO anon;
GRANT ALL ON TABLE public.fragment_flags TO authenticated;
GRANT ALL ON TABLE public.fragment_flags TO service_role;

GRANT ALL ON TABLE public.fragment_reaction_types TO anon;
GRANT ALL ON TABLE public.fragment_reaction_types TO authenticated;
GRANT ALL ON TABLE public.fragment_reaction_types TO service_role;

GRANT ALL ON TABLE public.fragment_reactions TO anon;
GRANT ALL ON TABLE public.fragment_reactions TO authenticated;
GRANT ALL ON TABLE public.fragment_reactions TO service_role;

GRANT ALL ON TABLE public.fragments TO anon;
GRANT ALL ON TABLE public.fragments TO authenticated;
GRANT ALL ON TABLE public.fragments TO service_role;

GRANT ALL ON TABLE public.fragments_tags TO anon;
GRANT ALL ON TABLE public.fragments_tags TO authenticated;
GRANT ALL ON TABLE public.fragments_tags TO service_role;

GRANT ALL ON TABLE public.images_moderation TO anon;
GRANT ALL ON TABLE public.images_moderation TO authenticated;
GRANT ALL ON TABLE public.images_moderation TO service_role;

GRANT ALL ON TABLE public.message_reactions TO anon;
GRANT ALL ON TABLE public.message_reactions TO authenticated;
GRANT ALL ON TABLE public.message_reactions TO service_role;

GRANT ALL ON TABLE public.messages TO anon;
GRANT ALL ON TABLE public.messages TO authenticated;
GRANT ALL ON TABLE public.messages TO service_role;

GRANT ALL ON TABLE public.moderation_history TO anon;
GRANT ALL ON TABLE public.moderation_history TO authenticated;
GRANT ALL ON TABLE public.moderation_history TO service_role;

GRANT ALL ON TABLE public.muted_conversations TO anon;
GRANT ALL ON TABLE public.muted_conversations TO authenticated;
GRANT ALL ON TABLE public.muted_conversations TO service_role;

GRANT ALL ON TABLE public.muted_users TO anon;
GRANT ALL ON TABLE public.muted_users TO authenticated;
GRANT ALL ON TABLE public.muted_users TO service_role;

GRANT ALL ON TABLE public.notifications TO anon;
GRANT ALL ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;

GRANT ALL ON TABLE public.posts_moderation TO anon;
GRANT ALL ON TABLE public.posts_moderation TO authenticated;
GRANT ALL ON TABLE public.posts_moderation TO service_role;

GRANT ALL ON TABLE public.profile_photos TO anon;
GRANT ALL ON TABLE public.profile_photos TO authenticated;
GRANT ALL ON TABLE public.profile_photos TO service_role;

GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

GRANT ALL ON TABLE public.profiles_moderation TO anon;
GRANT ALL ON TABLE public.profiles_moderation TO authenticated;
GRANT ALL ON TABLE public.profiles_moderation TO service_role;

GRANT ALL ON TABLE public.report_appeals TO anon;
GRANT ALL ON TABLE public.report_appeals TO authenticated;
GRANT ALL ON TABLE public.report_appeals TO service_role;

GRANT ALL ON TABLE public.saved_fragments TO anon;
GRANT ALL ON TABLE public.saved_fragments TO authenticated;
GRANT ALL ON TABLE public.saved_fragments TO service_role;

GRANT ALL ON TABLE public.subscription_packages TO anon;
GRANT ALL ON TABLE public.subscription_packages TO authenticated;
GRANT ALL ON TABLE public.subscription_packages TO service_role;

-- Fix A2: read-only for user roles (REVOKE first: Supabase's default privileges
-- already granted ALL when the table was created).
REVOKE ALL ON TABLE public.subscriptions FROM anon, authenticated;
GRANT SELECT ON TABLE public.subscriptions TO anon;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;

GRANT ALL ON TABLE public.tags TO anon;
GRANT ALL ON TABLE public.tags TO authenticated;
GRANT ALL ON TABLE public.tags TO service_role;

GRANT ALL ON TABLE public.tag_count_discrepancies TO anon;
GRANT ALL ON TABLE public.tag_count_discrepancies TO authenticated;
GRANT ALL ON TABLE public.tag_count_discrepancies TO service_role;

GRANT ALL ON TABLE public.user_report_resolutions TO anon;
GRANT ALL ON TABLE public.user_report_resolutions TO authenticated;
GRANT ALL ON TABLE public.user_report_resolutions TO service_role;

GRANT ALL ON TABLE public.user_reports TO anon;
GRANT ALL ON TABLE public.user_reports TO authenticated;
GRANT ALL ON TABLE public.user_reports TO service_role;

GRANT ALL ON TABLE public.post_themes TO anon;
GRANT ALL ON TABLE public.post_themes TO authenticated;
GRANT ALL ON TABLE public.post_themes TO service_role;

GRANT ALL ON TABLE public.reposts TO anon;
GRANT ALL ON TABLE public.reposts TO authenticated;
GRANT ALL ON TABLE public.reposts TO service_role;

GRANT ALL ON TABLE public.push_tokens TO anon;
GRANT ALL ON TABLE public.push_tokens TO authenticated;
GRANT ALL ON TABLE public.push_tokens TO service_role;

GRANT ALL ON TABLE public.community_bans TO anon;
GRANT ALL ON TABLE public.community_bans TO authenticated;
GRANT ALL ON TABLE public.community_bans TO service_role;

GRANT ALL ON TABLE public.moderation_audit_log TO anon;
GRANT ALL ON TABLE public.moderation_audit_log TO authenticated;
GRANT ALL ON TABLE public.moderation_audit_log TO service_role;

GRANT ALL ON TABLE public.age_verification_warnings TO anon;
GRANT ALL ON TABLE public.age_verification_warnings TO authenticated;
GRANT ALL ON TABLE public.age_verification_warnings TO service_role;

GRANT ALL ON FUNCTION public.check_message_not_blocked() TO anon;
GRANT ALL ON FUNCTION public.check_message_not_blocked() TO authenticated;
GRANT ALL ON FUNCTION public.check_message_not_blocked() TO service_role;

GRANT ALL ON FUNCTION public.copy_community_to_report() TO anon;
GRANT ALL ON FUNCTION public.copy_community_to_report() TO authenticated;
GRANT ALL ON FUNCTION public.copy_community_to_report() TO service_role;

-- Security fixes

-- Policy helpers: policies run as the caller, so every API role needs EXECUTE.
GRANT EXECUTE ON FUNCTION public.is_site_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_site_staff() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_conversation_initiator(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.community_role(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_community_creator(uuid) TO anon, authenticated, service_role;

GRANT ALL ON FUNCTION public.guard_profile_privileged_columns() TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guard_profile_private() TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guard_age_warning_ack() TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guard_conversation_acceptance() TO anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.auto_accept_conversation() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_allow_messages(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_allow_messages(uuid) TO authenticated, service_role;

-- Fix A12: service role only.
REVOKE ALL ON FUNCTION public.set_account_status(uuid, uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_account_status(uuid, uuid, text, text, text, jsonb) TO service_role;

-- Fix A8: signed-in users only.
REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification(uuid, text, uuid, uuid, uuid) TO authenticated, service_role;

-- Fix A8 / history: users cannot insert these directly.
REVOKE INSERT ON TABLE public.notifications FROM anon, authenticated;
REVOKE INSERT ON TABLE public.comment_edit_history FROM anon, authenticated;

-- Fix A5: private profile table. Never readable by anon.
REVOKE ALL ON TABLE public.profile_private FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profile_private TO authenticated;
GRANT ALL ON TABLE public.profile_private TO service_role;

-- ======================================================================
-- REALTIME
-- ======================================================================

DO $$
DECLARE
  t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  FOREACH t IN ARRAY ARRAY['fragments', 'fragment_comments', 'messages', 'notifications'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- ======================================================================
-- SEED DATA (no user data)
-- ======================================================================

-- General topic tags (from backup.sql; slug derived with 010's backfill rule)
INSERT INTO public.tags (id, tag, slug, colour) VALUES
  ('38c1ce6d-e2bf-4dd2-aee2-b6d0c211ce0d', 'Inspiration', 'inspiration', '#3B82F6'),
  ('891ea3fc-fff0-424e-9803-2b8b1a02bbec', 'Motivation', 'motivation', '#10B981'),
  ('7ac31f52-dc34-4257-9c2f-27be5aec9075', 'Wellness', 'wellness', '#6366F1'),
  ('ed6a1bf9-1f6d-403c-b53b-27f24edf2fe7', 'Lifestyle', 'lifestyle', '#8B5CF6'),
  ('6169b802-1bed-45f0-9b45-b0c03b5ad023', 'Travel', 'travel', '#EF4444'),
  ('01f67a5f-288c-4503-bffc-328f38d5064f', 'Photography', 'photography', '#F59E0B'),
  ('9ba1f972-46e8-4434-9ca5-15b26f1db8e2', 'Fitness', 'fitness', '#10B981'),
  ('fe95b34c-2525-4fcd-8ac6-da5fd5c4fd09', 'Health', 'health', '#6366F1'),
  ('2b29a1a8-af09-4792-b319-79933ec2555c', 'Technology', 'technology', '#3B82F6'),
  ('94e7f309-bce4-4df8-8277-c08b2ed2e515', 'Science', 'science', '#8B5CF6'),
  ('4ad71219-2aec-439a-91ee-07c321f0dfa7', 'Education', 'education', '#F59E0B'),
  ('02ec383e-6997-4797-a5ba-1e1caf7c8473', 'Career', 'career', '#10B981'),
  ('4e83c427-f09d-4bc4-a421-732f5080c22d', 'Productivity', 'productivity', '#3B82F6'),
  ('84f0d246-5169-4600-a61d-6b1177b27ae8', 'Art', 'art', '#EF4444'),
  ('537fe1ac-dd01-43b3-a7b7-019614ec9795', 'Music', 'music', '#8B5CF6'),
  ('8fad9985-4c99-4e98-8fdd-3e12dd9f3b99', 'Books', 'books', '#6366F1'),
  ('121cf582-dfae-4d1d-927f-8b9226dbef12', 'Movies', 'movies', '#F59E0B'),
  ('3f3bf300-35a3-4637-8667-166777ea776d', 'Nature', 'nature', '#10B981'),
  ('4a938321-fca1-4928-9f11-b100229e57d0', 'Sustainability', 'sustainability', '#3B82F6'),
  ('4bfee8d1-f7c7-4c2e-bf99-e22ad52fd1b1', 'Creativity', 'creativity', '#EF4444'),
  ('e42ebc8d-2fdd-4800-8b0e-40f9846302c1', 'Learning', 'learning', '#6366F1'),
  ('f1b2addf-01b1-4cfa-9daa-9286a800df43', 'Community', 'community', '#8B5CF6'),
  ('a98159e1-e945-422a-a2a3-da9721115c1d', 'Growth', 'growth', '#10B981'),
  ('d8333d99-c79e-4ae8-8d7d-91ea18e42d2f', 'Mindfulness', 'mindfulness', '#3B82F6'),
  ('e6fc8ef7-6425-4254-9c72-91d1fc9a1d70', 'Adventure', 'adventure', '#F59E0B'),
  ('e83909a2-6a5f-49a9-abc9-9376747d3701', 'Friendship', 'friendship', '#EF4444'),
  ('849e0a5f-ddf3-4a23-aab7-3401142cad22', 'Positivity', 'positivity', '#6366F1'),
  ('2b6d96bb-54e8-4f11-9615-01c28bff7f38', 'Design', 'design', '#8B5CF6'),
  ('23976050-66f1-429e-8c0e-d3b3a84a37d0', 'Innovation', 'innovation', '#3B82F6'),
  ('d3286438-1339-4ba3-a73e-14bad6e6dd5f', 'Culture', 'culture', '#10B981'),
  ('35f63574-916e-45d4-84f5-785f32fb7208', 'Food', 'food', '#F59E0B'),
  ('fadd98d1-a6c7-42f3-9de4-2491fc4d194c', 'Cooking', 'cooking', '#EF4444'),
  ('7e42b59a-d629-4dd0-8889-3d657e98373f', 'Environment', 'environment', '#6366F1'),
  ('09923017-f062-4e65-b88f-36feea1e3b2d', 'DIY', 'diy', '#8B5CF6'),
  ('7a1e0871-75c0-47eb-aed4-9d2f3cda47da', 'Pets', 'pets', '#3B82F6'),
  ('115b9dd9-4d6f-4a9c-a689-879a83da7ce5', 'Gaming', 'gaming', '#10B981'),
  ('05cfa691-dc33-4f28-8284-445a20c616c2', 'Coding', 'coding', '#F59E0B'),
  ('1891b94c-7fd7-4c60-a1e7-bf4034892af5', 'Writing', 'writing', '#EF4444'),
  ('b8385e11-70ba-4208-a501-34dfcec83938', 'Mental Health', 'mental-health', '#6366F1'),
  ('939139da-9c3e-416b-b3d7-7122339e442a', 'Self-Care', 'self-care', '#8B5CF6'),
  ('7fa2de3f-90f5-47c9-b20c-4c2cffd35f38', 'Personal Development', 'personal-development', '#3B82F6'),
  ('041c2a94-356e-4420-a151-9d53e7332e5f', 'Sports', 'sports', '#10B981'),
  ('547ec6fc-d52d-4b4d-8d9b-6efcf1b05f42', 'Outdoor', 'outdoor', '#F59E0B'),
  ('53620108-add0-449e-b02e-f8fccff8ee10', 'Comedy', 'comedy', '#EF4444'),
  ('e7ff9e48-6ba9-43c9-9140-082356149477', 'Entrepreneurship', 'entrepreneurship', '#6366F1'),
  ('ce2b58ba-7ef1-4642-9bb3-a83f991babbe', 'Hobbies', 'hobbies', '#8B5CF6'),
  ('f58c5e2f-7f47-41d6-b531-b45b0bee27eb', 'Diversity', 'diversity', '#3B82F6'),
  ('06940a41-b683-4439-9005-2954e11b5604', 'Inclusion', 'inclusion', '#10B981');

-- 010 curated vocabulary: trigger warnings and themes. The 8 explicit sexual
-- 'kink' category rows from 010 are intentionally not inserted.
INSERT INTO public.tags (tag, slug, category, is_sensitive, description) VALUES
  ('Violence',        'violence',        'trigger', true, 'Graphic physical violence or injury'),
  ('Self-harm',       'self-harm',       'trigger', true, 'Depictions of self-harm or suicidal ideation'),
  ('Depression',      'depression',      'trigger', true, 'Heavy depression or despair themes'),
  ('Eating disorder', 'eating-disorder', 'trigger', true, 'Eating disorders or disordered eating'),
  ('Abuse',           'abuse',           'trigger', true, 'Physical, emotional, or domestic abuse'),
  ('Substance use',   'substance-use',   'trigger', true, 'Heavy alcohol, drug, or substance abuse'),
  ('Grief',           'grief',           'trigger', true, 'Death and bereavement'),
  ('Body horror',     'body-horror',     'trigger', true, 'Body horror or medical gore'),
  ('Angst',           'angst',           'theme', false, 'Emotional distress and heavy feelings'),
  ('Fluff',           'fluff',           'theme', false, 'Light, warm, comforting'),
  ('Slow burn',       'slow-burn',       'theme', false, 'Slow-burn romantic tension'),
  ('Enemies to lovers','enemies-to-lovers','theme', false, 'Enemies-to-lovers arc'),
  ('Hurt/Comfort',    'hurt-comfort',    'theme', false, 'Hurt and comfort'),
  ('AU',              'au',              'theme', false, 'Alternate universe')
ON CONFLICT (slug) DO UPDATE SET
  category = EXCLUDED.category,
  is_sensitive = EXCLUDED.is_sensitive,
  description = EXCLUDED.description;

-- Reaction types (from backup.sql)
INSERT INTO public.fragment_reaction_types (id, type, emoji, display_order, is_active) VALUES
  ('daa3148f-b839-4a06-8bb8-319bfe14a5cd', 'like', '👍', '1', 't');

-- 006 post themes
INSERT INTO public.post_themes (name, display_name, emoji_set, color, display_order) VALUES
  ('general', 'General', '[{"emoji": "\u2764\uFE0F", "label": "Like", "type": "like"}]', null, 0),
  ('vent', 'Vent', '[{"emoji": "\uD83E\uDD17", "label": "Hug", "type": "hug"}, {"emoji": "\uD83D\uDE14", "label": "Feel you", "type": "feel-you"}, {"emoji": "\uD83D\uDCAA", "label": "Stay strong", "type": "stay-strong"}, {"emoji": "\u2764\uFE0F", "label": "Love", "type": "love"}]', '#8B5CF6', 1),
  ('creative', 'Creative', '[{"emoji": "\uD83D\uDD25", "label": "Fire", "type": "fire"}, {"emoji": "\uD83D\uDC4F", "label": "Clap", "type": "clap"}, {"emoji": "\u2764\uFE0F", "label": "Love", "type": "love"}, {"emoji": "\u2728", "label": "Inspire", "type": "inspire"}]', '#F59E0B', 2),
  ('discussion', 'Discussion', '[{"emoji": "\uD83D\uDC4D", "label": "Agree", "type": "agree"}, {"emoji": "\uD83D\uDC4E", "label": "Disagree", "type": "disagree"}, {"emoji": "\uD83E\uDD14", "label": "Thinking", "type": "thinking"}, {"emoji": "\uD83D\uDCA1", "label": "Insightful", "type": "insightful"}]', '#3B82F6', 3)
ON CONFLICT (name) DO NOTHING;

-- Subscription packages (from backup.sql). stripe_price_id is left NULL: set it per package
-- from your Stripe dashboard before checkout can work.
INSERT INTO public.subscription_packages (id, name, display_name, description, price_aud_cents, max_photos, features, is_active, display_order) VALUES
  ('20e70597-c427-497b-b257-461179adbd22', 'free', 'Free', 'Get started with basic features', '0', '3', '{}', 't', '1'),
  ('2d0478de-57bc-48a5-9852-c59b1711ed2a', 'premium', 'Premium', 'Unlock advanced features and more storage', '999', '10', '{}', 't', '2'),
  ('4754b924-3b51-4b33-836f-07e212596fe3', 'pro', 'Pro', 'Everything in Premium plus priority support', '1999', '50', '{}', 't', '3');

COMMIT;
