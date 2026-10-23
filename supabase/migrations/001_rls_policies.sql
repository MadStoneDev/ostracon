-- ============================================================
-- Phase 1: Row Level Security (RLS) Policies
-- Enable RLS on all tables and create appropriate policies
-- Idempotent: drops existing policies before (re)creating them
-- ============================================================

-- ===================== PROFILES =====================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read profiles" ON profiles;
CREATE POLICY "Anyone can read profiles"
  ON profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY "Users can insert own profile"
  ON profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- ===================== FRAGMENTS (POSTS) =====================
ALTER TABLE fragments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read published fragments" ON fragments;
CREATE POLICY "Anyone can read published fragments"
  ON fragments FOR SELECT
  USING (is_draft = false OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own fragments" ON fragments;
CREATE POLICY "Users can insert own fragments"
  ON fragments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own fragments" ON fragments;
CREATE POLICY "Users can update own fragments"
  ON fragments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own fragments" ON fragments;
CREATE POLICY "Users can delete own fragments"
  ON fragments FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== FRAGMENT COMMENTS =====================
ALTER TABLE fragment_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read comments" ON fragment_comments;
CREATE POLICY "Anyone can read comments"
  ON fragment_comments FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert comments" ON fragment_comments;
CREATE POLICY "Authenticated users can insert comments"
  ON fragment_comments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own comments" ON fragment_comments;
CREATE POLICY "Users can delete own comments"
  ON fragment_comments FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== FRAGMENT REACTIONS =====================
ALTER TABLE fragment_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read reactions" ON fragment_reactions;
CREATE POLICY "Anyone can read reactions"
  ON fragment_reactions FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own reactions" ON fragment_reactions;
CREATE POLICY "Users can insert own reactions"
  ON fragment_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own reactions" ON fragment_reactions;
CREATE POLICY "Users can delete own reactions"
  ON fragment_reactions FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== FRAGMENT REACTION TYPES =====================
ALTER TABLE fragment_reaction_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read reaction types" ON fragment_reaction_types;
CREATE POLICY "Anyone can read reaction types"
  ON fragment_reaction_types FOR SELECT
  USING (true);

-- ===================== FRAGMENTS_TAGS =====================
ALTER TABLE fragments_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read fragment tags" ON fragments_tags;
CREATE POLICY "Anyone can read fragment tags"
  ON fragments_tags FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert tags for own fragments" ON fragments_tags;
CREATE POLICY "Users can insert tags for own fragments"
  ON fragments_tags FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete tags for own fragments" ON fragments_tags;
CREATE POLICY "Users can delete tags for own fragments"
  ON fragments_tags FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM fragments WHERE fragments.id = fragment_id AND fragments.user_id = auth.uid()
    )
  );

-- ===================== TAGS =====================
ALTER TABLE tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read tags" ON tags;
CREATE POLICY "Anyone can read tags"
  ON tags FOR SELECT
  USING (true);

-- ===================== FOLLOWS =====================
ALTER TABLE follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read follows" ON follows;
CREATE POLICY "Anyone can read follows"
  ON follows FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own follows" ON follows;
CREATE POLICY "Users can insert own follows"
  ON follows FOR INSERT
  WITH CHECK (auth.uid() = follower_id);

DROP POLICY IF EXISTS "Users can delete own follows" ON follows;
CREATE POLICY "Users can delete own follows"
  ON follows FOR DELETE
  USING (auth.uid() = follower_id);

-- ===================== BLOCKED USERS =====================
ALTER TABLE blocked_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own blocks" ON blocked_users;
CREATE POLICY "Users can read own blocks"
  ON blocked_users FOR SELECT
  USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "Users can insert own blocks" ON blocked_users;
CREATE POLICY "Users can insert own blocks"
  ON blocked_users FOR INSERT
  WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "Users can delete own blocks" ON blocked_users;
CREATE POLICY "Users can delete own blocks"
  ON blocked_users FOR DELETE
  USING (auth.uid() = blocker_id);

-- ===================== MUTED USERS =====================
ALTER TABLE muted_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own mutes" ON muted_users;
CREATE POLICY "Users can read own mutes"
  ON muted_users FOR SELECT
  USING (auth.uid() = muter_id);

DROP POLICY IF EXISTS "Users can insert own mutes" ON muted_users;
CREATE POLICY "Users can insert own mutes"
  ON muted_users FOR INSERT
  WITH CHECK (auth.uid() = muter_id);

DROP POLICY IF EXISTS "Users can delete own mutes" ON muted_users;
CREATE POLICY "Users can delete own mutes"
  ON muted_users FOR DELETE
  USING (auth.uid() = muter_id);

-- ===================== CONVERSATIONS =====================
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can read conversations" ON conversations;
CREATE POLICY "Participants can read conversations"
  ON conversations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants
      WHERE conversation_participants.conversation_id = id
        AND conversation_participants.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create conversations" ON conversations;
CREATE POLICY "Authenticated users can create conversations"
  ON conversations FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Participants can update conversations" ON conversations;
CREATE POLICY "Participants can update conversations"
  ON conversations FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants
      WHERE conversation_participants.conversation_id = id
        AND conversation_participants.user_id = auth.uid()
    )
  );

-- ===================== CONVERSATION PARTICIPANTS =====================
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can read conversation participants" ON conversation_participants;
CREATE POLICY "Participants can read conversation participants"
  ON conversation_participants FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants AS cp
      WHERE cp.conversation_id = conversation_id
        AND cp.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated users can insert participants" ON conversation_participants;
CREATE POLICY "Authenticated users can insert participants"
  ON conversation_participants FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can remove themselves from conversations" ON conversation_participants;
CREATE POLICY "Users can remove themselves from conversations"
  ON conversation_participants FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== MESSAGES =====================
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can read messages" ON messages;
CREATE POLICY "Participants can read messages"
  ON messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM conversation_participants
      WHERE conversation_participants.conversation_id = messages.conversation_id
        AND conversation_participants.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Participants can insert messages" ON messages;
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

-- ===================== MESSAGE REACTIONS =====================
ALTER TABLE message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can read message reactions" ON message_reactions;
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

DROP POLICY IF EXISTS "Users can insert own message reactions" ON message_reactions;
CREATE POLICY "Users can insert own message reactions"
  ON message_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own message reactions" ON message_reactions;
CREATE POLICY "Users can delete own message reactions"
  ON message_reactions FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== MUTED CONVERSATIONS =====================
ALTER TABLE muted_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own muted conversations" ON muted_conversations;
CREATE POLICY "Users can read own muted conversations"
  ON muted_conversations FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own muted conversations" ON muted_conversations;
CREATE POLICY "Users can insert own muted conversations"
  ON muted_conversations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own muted conversations" ON muted_conversations;
CREATE POLICY "Users can delete own muted conversations"
  ON muted_conversations FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== NOTIFICATIONS =====================
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own notifications" ON notifications;
CREATE POLICY "Users can read own notifications"
  ON notifications FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users can insert notifications" ON notifications;
CREATE POLICY "Authenticated users can insert notifications"
  ON notifications FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can update own notifications" ON notifications;
CREATE POLICY "Users can update own notifications"
  ON notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ===================== COMMUNITIES =====================
ALTER TABLE communities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read communities" ON communities;
CREATE POLICY "Anyone can read communities"
  ON communities FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins can update communities" ON communities;
CREATE POLICY "Admins can update communities"
  ON communities FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM community_members
      WHERE community_members.community_id = id
        AND community_members.user_id = auth.uid()
        AND community_members.role IN ('admin', 'owner')
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create communities" ON communities;
CREATE POLICY "Authenticated users can create communities"
  ON communities FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- ===================== COMMUNITY MEMBERS =====================
ALTER TABLE community_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read community members" ON community_members;
CREATE POLICY "Anyone can read community members"
  ON community_members FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can join communities" ON community_members;
CREATE POLICY "Authenticated users can join communities"
  ON community_members FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can leave communities or admins can remove" ON community_members;
CREATE POLICY "Users can leave communities or admins can remove"
  ON community_members FOR DELETE
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM community_members AS cm
      WHERE cm.community_id = community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'owner')
    )
  );

DROP POLICY IF EXISTS "Admins can update member roles" ON community_members;
CREATE POLICY "Admins can update member roles"
  ON community_members FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM community_members AS cm
      WHERE cm.community_id = community_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('admin', 'owner')
    )
  );

-- ===================== COMMUNITY JOIN REQUESTS =====================
ALTER TABLE community_join_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and requesters can read join requests" ON community_join_requests;
CREATE POLICY "Admins and requesters can read join requests"
  ON community_join_requests FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM community_members
      WHERE community_members.community_id = community_join_requests.community_id
        AND community_members.user_id = auth.uid()
        AND community_members.role IN ('admin', 'owner')
    )
  );

DROP POLICY IF EXISTS "Users can create join requests" ON community_join_requests;
CREATE POLICY "Users can create join requests"
  ON community_join_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can update join requests" ON community_join_requests;
CREATE POLICY "Admins can update join requests"
  ON community_join_requests FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM community_members
      WHERE community_members.community_id = community_join_requests.community_id
        AND community_members.user_id = auth.uid()
        AND community_members.role IN ('admin', 'owner')
    )
  );

DROP POLICY IF EXISTS "Users can delete own join requests" ON community_join_requests;
CREATE POLICY "Users can delete own join requests"
  ON community_join_requests FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== FRAGMENT FLAGS (REPORTS) =====================
ALTER TABLE fragment_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read all flags" ON fragment_flags;
CREATE POLICY "Moderators can read all flags"
  ON fragment_flags FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create flags" ON fragment_flags;
CREATE POLICY "Authenticated users can create flags"
  ON fragment_flags FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);

-- ===================== FRAGMENT FLAG RESOLUTIONS =====================
ALTER TABLE fragment_flag_resolutions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read flag resolutions" ON fragment_flag_resolutions;
CREATE POLICY "Moderators can read flag resolutions"
  ON fragment_flag_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can insert flag resolutions" ON fragment_flag_resolutions;
CREATE POLICY "Moderators can insert flag resolutions"
  ON fragment_flag_resolutions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can update flag resolutions" ON fragment_flag_resolutions;
CREATE POLICY "Moderators can update flag resolutions"
  ON fragment_flag_resolutions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== USER REPORTS =====================
ALTER TABLE user_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read user reports" ON user_reports;
CREATE POLICY "Moderators can read user reports"
  ON user_reports FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create user reports" ON user_reports;
CREATE POLICY "Authenticated users can create user reports"
  ON user_reports FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);

-- ===================== USER REPORT RESOLUTIONS =====================
ALTER TABLE user_report_resolutions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read report resolutions" ON user_report_resolutions;
CREATE POLICY "Moderators can read report resolutions"
  ON user_report_resolutions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can insert report resolutions" ON user_report_resolutions;
CREATE POLICY "Moderators can insert report resolutions"
  ON user_report_resolutions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== FLAG APPEALS =====================
ALTER TABLE flag_appeals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own appeals, mods can read all" ON flag_appeals;
CREATE POLICY "Users can read own appeals, mods can read all"
  ON flag_appeals FOR SELECT
  USING (
    auth.uid() = appealed_by
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Users can create own appeals" ON flag_appeals;
CREATE POLICY "Users can create own appeals"
  ON flag_appeals FOR INSERT
  WITH CHECK (auth.uid() = appealed_by);

DROP POLICY IF EXISTS "Moderators can update appeals" ON flag_appeals;
CREATE POLICY "Moderators can update appeals"
  ON flag_appeals FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== REPORT APPEALS =====================
ALTER TABLE report_appeals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own report appeals, mods can read all" ON report_appeals;
CREATE POLICY "Users can read own report appeals, mods can read all"
  ON report_appeals FOR SELECT
  USING (
    auth.uid() = appealed_by
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Users can create own report appeals" ON report_appeals;
CREATE POLICY "Users can create own report appeals"
  ON report_appeals FOR INSERT
  WITH CHECK (auth.uid() = appealed_by);

DROP POLICY IF EXISTS "Moderators can update report appeals" ON report_appeals;
CREATE POLICY "Moderators can update report appeals"
  ON report_appeals FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== MODERATION HISTORY =====================
ALTER TABLE moderation_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read moderation history" ON moderation_history;
CREATE POLICY "Moderators can read moderation history"
  ON moderation_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can insert moderation history" ON moderation_history;
CREATE POLICY "Moderators can insert moderation history"
  ON moderation_history FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== IMAGES MODERATION =====================
ALTER TABLE images_moderation ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read images moderation" ON images_moderation;
CREATE POLICY "Moderators can read images moderation"
  ON images_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can update images moderation" ON images_moderation;
CREATE POLICY "Moderators can update images moderation"
  ON images_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== POSTS MODERATION =====================
ALTER TABLE posts_moderation ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read posts moderation" ON posts_moderation;
CREATE POLICY "Moderators can read posts moderation"
  ON posts_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can update posts moderation" ON posts_moderation;
CREATE POLICY "Moderators can update posts moderation"
  ON posts_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== PROFILES MODERATION =====================
ALTER TABLE profiles_moderation ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Moderators can read profiles moderation" ON profiles_moderation;
CREATE POLICY "Moderators can read profiles moderation"
  ON profiles_moderation FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

DROP POLICY IF EXISTS "Moderators can update profiles moderation" ON profiles_moderation;
CREATE POLICY "Moderators can update profiles moderation"
  ON profiles_moderation FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND (profiles.is_moderator = true OR profiles.is_admin = true)
    )
  );

-- ===================== COMMENT EDIT HISTORY =====================
ALTER TABLE comment_edit_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read comment edit history" ON comment_edit_history;
CREATE POLICY "Anyone can read comment edit history"
  ON comment_edit_history FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own comment edit history" ON comment_edit_history;
CREATE POLICY "Users can insert own comment edit history"
  ON comment_edit_history FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- ===================== COMMENT REACTIONS =====================
ALTER TABLE comment_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read comment reactions" ON comment_reactions;
CREATE POLICY "Anyone can read comment reactions"
  ON comment_reactions FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own comment reactions" ON comment_reactions;
CREATE POLICY "Users can insert own comment reactions"
  ON comment_reactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own comment reactions" ON comment_reactions;
CREATE POLICY "Users can delete own comment reactions"
  ON comment_reactions FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== SAVED FRAGMENTS =====================
ALTER TABLE saved_fragments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own saved fragments" ON saved_fragments;
CREATE POLICY "Users can read own saved fragments"
  ON saved_fragments FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own saved fragments" ON saved_fragments;
CREATE POLICY "Users can insert own saved fragments"
  ON saved_fragments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own saved fragments" ON saved_fragments;
CREATE POLICY "Users can delete own saved fragments"
  ON saved_fragments FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== PROFILE PHOTOS =====================
ALTER TABLE profile_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read profile photos" ON profile_photos;
CREATE POLICY "Anyone can read profile photos"
  ON profile_photos FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own profile photos" ON profile_photos;
CREATE POLICY "Users can insert own profile photos"
  ON profile_photos FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own profile photos" ON profile_photos;
CREATE POLICY "Users can delete own profile photos"
  ON profile_photos FOR DELETE
  USING (auth.uid() = user_id);

-- ===================== SUBSCRIPTION PACKAGES =====================
ALTER TABLE subscription_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read subscription packages" ON subscription_packages;
CREATE POLICY "Anyone can read subscription packages"
  ON subscription_packages FOR SELECT
  USING (true);

-- ===================== SUBSCRIPTIONS =====================
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own subscriptions" ON subscriptions;
CREATE POLICY "Users can read own subscriptions"
  ON subscriptions FOR SELECT
  USING (auth.uid() = profile_id);

DROP POLICY IF EXISTS "Users can insert own subscriptions" ON subscriptions;
CREATE POLICY "Users can insert own subscriptions"
  ON subscriptions FOR INSERT
  WITH CHECK (auth.uid() = profile_id);

DROP POLICY IF EXISTS "Users can update own subscriptions" ON subscriptions;
CREATE POLICY "Users can update own subscriptions"
  ON subscriptions FOR UPDATE
  USING (auth.uid() = profile_id)
  WITH CHECK (auth.uid() = profile_id);
