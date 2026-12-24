-- ============================================================================
-- check-migrations.sql: which migrations the database actually has.
--
-- Read-only: one SELECT, it changes nothing. Paste it into Supabase Studio's
-- SQL editor and run it before running a migration, to see where the
-- database is. One row per migration:
--
--   migration  the file's number (019, 028 ... 037)
--   status     applied: everything that migration makes is there
--              partly:  some of it is there, some isn't
--              missing: none of it is there
--   missing    what's not there (empty when applied)
--
-- Each migration is judged by the objects it makes (columns, constraints,
-- indexes, functions and the columns they return, triggers, policies,
-- grants), as they stand after every later migration has run: a later one
-- that changes something keeps what the earlier one checked for.
--
-- 019 is here because 029's set_fragment_reaction() relies on its
-- one-reaction-per-post index (ON CONFLICT (fragment_id, user_id)); 036
-- repairs it. 036 reads "missing" until 036 has been run.
--
-- scripts/test-db.sh runs it after every migration has been applied (all
-- applied), and on a copy of the production history (F.38).
-- ============================================================================

WITH c(migration, what, ok) AS (
  VALUES
  -- 019: one reaction per person per post ---------------------------------
  ('019', 'unique index fragment_reactions_one_per_post (fragment_id, user_id)',
   EXISTS (SELECT 1 FROM pg_index i
            WHERE i.indexrelid = to_regclass('public.fragment_reactions_one_per_post')
              AND i.indisunique AND i.indpred IS NULL
              AND i.indnkeyatts = 2
              AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
                     FROM pg_attribute a
                    WHERE a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey))
                  = ARRAY['fragment_id', 'user_id'])),
  ('019', 'index idx_fragment_reactions_fragment_key_recent',
   to_regclass('public.idx_fragment_reactions_fragment_key_recent') IS NOT NULL),
  ('019', 'old index fragment_reactions_one_per_set dropped',
   to_regclass('public.fragment_reactions_one_per_set') IS NULL),

  -- 028: scheduled quote unpublished ---------------------------------------
  ('028', 'notifications.type allows scheduled_unpublished',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass AND conname = 'notifications_type_check'
              AND pg_get_constraintdef(oid) LIKE '%''scheduled_unpublished''%')),
  ('028', 'push_outbox.category allows post_status',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.push_outbox'::regclass AND conname = 'push_outbox_category_check'
              AND pg_get_constraintdef(oid) LIKE '%''post_status''%')),

  -- 029: reactions rework and sensitive posts -------------------------------
  ('029', 'fragment_reactions.reaction_set dropped',
   NOT EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'fragment_reactions'
                  AND column_name = 'reaction_set')),
  ('029', 'function reaction_set_for() dropped',
   to_regprocedure('public.reaction_set_for(text, boolean)') IS NULL),
  ('029', 'functions reaction_keys(), reaction_group(), reaction_fits_sensitive()',
   to_regprocedure('public.reaction_keys()') IS NOT NULL
   AND to_regprocedure('public.reaction_group(text)') IS NOT NULL
   AND to_regprocedure('public.reaction_fits_sensitive(text)') IS NOT NULL),
  ('029', 'reaction_keys() has the 31 keys',
   CASE WHEN to_regprocedure('public.reaction_keys()') IS NOT NULL
        THEN (SELECT EXISTS (SELECT 1 FROM pg_proc
                              WHERE oid = to_regprocedure('public.reaction_keys()')
                                AND prosrc LIKE '%''unamused''%' AND prosrc LIKE '%''hug''%'))
        ELSE false END),
  ('029', 'check constraint fragment_reactions_reaction_key_valid',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.fragment_reactions'::regclass
              AND conname = 'fragment_reactions_reaction_key_valid' AND contype = 'c')),
  ('029', 'fragments.is_sensitive',
   EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'fragments' AND column_name = 'is_sensitive')),
  ('029', 'fragments.quote_hidden',
   EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'fragments' AND column_name = 'quote_hidden')),
  ('029', 'trigger trg_fragment_became_sensitive',
   EXISTS (SELECT 1 FROM pg_trigger
            WHERE tgrelid = 'public.fragments'::regclass AND tgname = 'trg_fragment_became_sensitive')),
  ('029', 'trigger trg_check_fragment_reaction',
   EXISTS (SELECT 1 FROM pg_trigger
            WHERE tgrelid = 'public.fragment_reactions'::regclass AND tgname = 'trg_check_fragment_reaction')),
  ('029', 'fragment_reaction_summaries() returns viewer_count (F.33 copy)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.fragment_reaction_summaries(uuid[])')
              AND 'viewer_count' = ANY (proargnames))),
  ('029', 'fragment_people_all() returns reaction_key (F.33 copy)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.fragment_people_all(uuid, text)')
              AND 'reaction_key' = ANY (proargnames))),
  ('029', 'fragment_people() returns reaction_key (F.33 copy)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.fragment_people(uuid, text, timestamp with time zone, uuid, integer)')
              AND 'reaction_key' = ANY (proargnames))),
  ('029', 'set_fragment_reaction() takes a key (no sets)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.set_fragment_reaction(uuid, text)')
              AND prosrc LIKE '%reaction_fits_sensitive%')),

  -- 030: photos and reactions for mutuals only --------------------------------
  ('030', 'profile_visible_to_viewer() checks mutuals',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.profile_visible_to_viewer(uuid)')
              AND prosrc LIKE '%f.follower_id = p_user_id AND f.following_id = auth.uid()%')),

  -- 031: server writes and revisions ------------------------------------------
  ('031', 'fragments.revision',
   EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'fragments' AND column_name = 'revision')),
  ('031', 'triggers trg_fragment_revision, trg_notification_anonymity',
   EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.fragments'::regclass AND tgname = 'trg_fragment_revision')
   AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.notifications'::regclass AND tgname = 'trg_notification_anonymity')),
  ('031', 'index idx_notifications_fragment',
   to_regclass('public.idx_notifications_fragment') IS NOT NULL),
  ('031', 'functions viewer_can_see_fragment(), act_as(), follow_counts(), comment_like_summaries()',
   to_regprocedure('public.viewer_can_see_fragment(uuid)') IS NOT NULL
   AND to_regprocedure('public.act_as(uuid)') IS NOT NULL
   AND to_regprocedure('public.follow_counts(uuid)') IS NOT NULL
   AND to_regprocedure('public.comment_like_summaries(uuid[])') IS NOT NULL),
  ('031', 'functions set_fragment_reaction_as(), create_notification_as(), invite_to_group_as()',
   to_regprocedure('public.set_fragment_reaction_as(uuid, uuid, text)') IS NOT NULL
   AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'create_notification_as' AND pronamespace = 'public'::regnamespace)
   AND to_regprocedure('public.invite_to_group_as(uuid, uuid, uuid)') IS NOT NULL),
  ('031', 'notifications.type allows scheduled_unpublished_community',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass AND conname = 'notifications_type_check'
              AND pg_get_constraintdef(oid) LIKE '%''scheduled_unpublished_community''%')),

  -- 032: activity lockdown ------------------------------------------------------
  ('032', 'fragment_reactions closed to anon and authenticated',
   NOT has_table_privilege('authenticated', 'public.fragment_reactions', 'SELECT')
   AND NOT has_table_privilege('anon', 'public.fragment_reactions', 'SELECT')),
  ('032', 'policies on follows, comment_reactions, fragment_comments, comment_edit_history',
   EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'follows'
             AND policyname = 'Read follows you are part of')
   AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'comment_reactions'
             AND policyname = 'Read your own comment likes')
   AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fragment_comments'
             AND policyname = 'Read comments on posts you can see')
   AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'comment_edit_history'
             AND policyname = 'Staff read comment edit history')),
  ('032', 'policy "Read your memberships and who runs a community"',
   EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'community_members'
             AND policyname = 'Read your memberships and who runs a community')),
  ('032', 'set_fragment_reaction() not callable by authenticated',
   CASE WHEN to_regprocedure('public.set_fragment_reaction(uuid, text)') IS NOT NULL
        THEN NOT has_function_privilege('authenticated', 'public.set_fragment_reaction(uuid, text)', 'EXECUTE')
        ELSE false END),

  -- 033: scheduled posts --------------------------------------------------------
  ('033', 'fragments.scheduled_for, sensitive_confirmed, release_failures, announce_pending',
   (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'fragments'
       AND column_name IN ('scheduled_for', 'sensitive_confirmed', 'release_failures', 'announce_pending')) = 4),
  ('033', 'constraint fragments_scheduled_state',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.fragments'::regclass AND conname = 'fragments_scheduled_state')),
  ('033', 'trigger auto_fragment_schedule',
   EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.fragments'::regclass AND tgname = 'auto_fragment_schedule')),
  ('033', 'functions release_scheduled_post(), note_release_failure(), react_to_fragment_as(), start_conversation_as()',
   to_regprocedure('public.release_scheduled_post(uuid, integer, boolean)') IS NOT NULL
   AND to_regprocedure('public.note_release_failure(uuid, integer)') IS NOT NULL
   AND to_regprocedure('public.react_to_fragment_as(uuid, uuid, text)') IS NOT NULL
   AND to_regprocedure('public.start_conversation_as(uuid, uuid[], boolean, text)') IS NOT NULL),
  ('033', 'policy "Read tags on posts you can see"',
   EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'fragments_tags'
             AND policyname = 'Read tags on posts you can see')),

  -- 034: write lockdown ---------------------------------------------------------
  ('034', 'no direct writes for authenticated (follows, fragments, profiles, notifications)',
   NOT has_table_privilege('authenticated', 'public.follows', 'INSERT')
   AND NOT has_table_privilege('authenticated', 'public.fragments', 'UPDATE')
   AND NOT has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
   AND NOT has_table_privilege('authenticated', 'public.notifications', 'INSERT')),
  ('034', 'no INSERT, UPDATE or DELETE policies left',
   NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND cmd IN ('INSERT', 'UPDATE', 'DELETE'))),
  ('034', 'policies "Mods can read community bans", "Users can read own push tokens"',
   EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'community_bans'
             AND policyname = 'Mods can read community bans')
   AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'push_tokens'
             AND policyname = 'Users can read own push tokens')),
  ('034', 'fragment_schedule_state() without 033''s conversion (run 034 again after 033)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.fragment_schedule_state()')
              AND prosrc NOT LIKE '%interval ''1 minute''%')),

  -- 035: Ostracon+ perks --------------------------------------------------------
  ('035', 'constraint subscriptions_package_or_grant',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.subscriptions'::regclass AND conname = 'subscriptions_package_or_grant')),
  ('035', 'profiles.profile_colour, profile_private.reader_theme and reader_font',
   (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public'
       AND (table_name, column_name) IN (('profiles', 'profile_colour'),
                                         ('profile_private', 'reader_theme'),
                                         ('profile_private', 'reader_font'))) = 3),
  ('035', 'tables pinned_posts, saved_collections, saved_collection_items',
   to_regclass('public.pinned_posts') IS NOT NULL
   AND to_regclass('public.saved_collections') IS NOT NULL
   AND to_regclass('public.saved_collection_items') IS NOT NULL),
  ('035', 'functions grant_plus(), remove_plus(), pin_post(), story_stats(), due_scheduled_posts(), unschedule_posts_of()',
   EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'grant_plus' AND pronamespace = 'public'::regnamespace)
   AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'remove_plus' AND pronamespace = 'public'::regnamespace)
   AND to_regprocedure('public.pin_post(uuid, uuid)') IS NOT NULL
   AND to_regprocedure('public.story_stats(uuid, uuid)') IS NOT NULL
   AND to_regprocedure('public.due_scheduled_posts(integer)') IS NOT NULL
   AND to_regprocedure('public.unschedule_posts_of(uuid, uuid, text)') IS NOT NULL),
  ('035', 'triggers trg_fragments_unpin, trg_communities_unschedule_posts',
   EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.fragments'::regclass AND tgname = 'trg_fragments_unpin')
   AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.communities'::regclass AND tgname = 'trg_communities_unschedule_posts')),
  ('035', 'notifications.type allows scheduled_community_deleted',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass AND conname = 'notifications_type_check'
              AND pg_get_constraintdef(oid) LIKE '%''scheduled_community_deleted''%')),

  -- 036: reactions repaired -----------------------------------------------------
  ('036', 'unique constraint fragment_reactions_one_per_post (fragment_id, user_id)',
   EXISTS (SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.fragment_reactions'::regclass
              AND conname = 'fragment_reactions_one_per_post' AND contype = 'u')),

  -- 037: a deleted community's posts are archived --------------------------------
  ('037', 'fragments.visibility allows archived',
   (SELECT count(*) FROM pg_constraint
     WHERE conrelid = 'public.fragments'::regclass
       AND conname IN ('fragments_visibility_valid', 'fragments_anonymous_rules')
       AND pg_get_constraintdef(oid) LIKE '%''archived''%') = 2),
  ('037', 'unschedule_community_posts() archives (run 037 again after 035)',
   EXISTS (SELECT 1 FROM pg_proc
            WHERE oid = to_regprocedure('public.unschedule_community_posts()')
              AND prosrc LIKE '%visibility = ''archived''%')),
  ('037', 'trigger trg_fragments_keep_archived',
   EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.fragments'::regclass AND tgname = 'trg_fragments_keep_archived')),
  ('037', 'read policies and viewer_can_see_fragment() leave archived posts out (run 037 again after 033)',
   (SELECT count(*) FROM pg_policies
     WHERE schemaname = 'public' AND tablename IN ('fragments', 'stories')
       AND policyname LIKE 'Read % the viewer is allowed to see' AND qual LIKE '%archived%') = 2
   AND EXISTS (SELECT 1 FROM pg_proc
                WHERE oid = to_regprocedure('public.viewer_can_see_fragment(uuid)') AND prosrc LIKE '%archived%'))
)
SELECT migration,
       CASE WHEN bool_and(ok) THEN 'applied'
            WHEN bool_or(ok) THEN 'partly'
            ELSE 'missing' END AS status,
       COALESCE(string_agg(what, '; ' ORDER BY what) FILTER (WHERE NOT ok), '') AS missing
  FROM c
 GROUP BY migration
 ORDER BY migration;
