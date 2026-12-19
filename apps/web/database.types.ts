export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12.2.12"
  }
  public: {
    Tables: {
      account_devices: {
        Row: {
          device_hash: string
          user_id: string
          first_seen_at: string
          last_seen_at: string
          seen_count: number
        }
        Insert: {
          device_hash: string
          user_id: string
          first_seen_at?: string
          last_seen_at?: string
          seen_count?: number
        }
        Update: {
          device_hash?: string
          user_id?: string
          first_seen_at?: string
          last_seen_at?: string
          seen_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "account_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      age_verification_warnings: {
        Row: {
          id: string
          user_id: string
          issued_by: string | null
          report_id: string | null
          reason: string | null
          issued_at: string
          acknowledged_at: string | null
          resolved_at: string | null
          resolution: string | null
        }
        Insert: {
          id?: string
          user_id: string
          issued_by?: string | null
          report_id?: string | null
          reason?: string | null
          issued_at?: string
          acknowledged_at?: string | null
          resolved_at?: string | null
          resolution?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          issued_by?: string | null
          report_id?: string | null
          reason?: string | null
          issued_at?: string
          acknowledged_at?: string | null
          resolved_at?: string | null
          resolution?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "age_verification_warnings_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "age_verification_warnings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_sessions: {
        Row: {
          session_id: string
          user_id: string
          platform: string | null
          first_seen_at: string
          last_seen_at: string
        }
        Insert: {
          session_id: string
          user_id: string
          platform?: string | null
          first_seen_at?: string
          last_seen_at?: string
        }
        Update: {
          session_id?: string
          user_id?: string
          platform?: string | null
          first_seen_at?: string
          last_seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          value: string
          updated_at: string
        }
        Insert: {
          key: string
          value: string
          updated_at?: string
        }
        Update: {
          key?: string
          value?: string
          updated_at?: string
        }
        Relationships: []
      }
      blocked_dm_attempts: {
        Row: {
          id: string
          sender_id: string
          conversation_id: string | null
          category: string
          content: string | null
          self_harm: boolean
          created_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          content_purged_at: string | null
        }
        Insert: {
          id?: string
          sender_id: string
          conversation_id?: string | null
          category: string
          content?: string | null
          self_harm?: boolean
          created_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          content_purged_at?: string | null
        }
        Update: {
          id?: string
          sender_id?: string
          conversation_id?: string | null
          category?: string
          content?: string | null
          self_harm?: boolean
          created_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          content_purged_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blocked_dm_attempts_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_dm_attempts_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_dm_attempts_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_users: {
        Row: {
          blocker_id: string
          blocked_id: string
          created_at: string | null
        }
        Insert: {
          blocker_id: string
          blocked_id: string
          created_at?: string | null
        }
        Update: {
          blocker_id?: string
          blocked_id?: string
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blocked_users_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_users_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_authors: {
        Row: {
          comment_id: string
          user_id: string
          created_at: string
        }
        Insert: {
          comment_id: string
          user_id: string
          created_at?: string
        }
        Update: {
          comment_id?: string
          user_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_authors_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: true
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_authors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_edit_history: {
        Row: {
          id: string
          comment_id: string
          previous_content: string
          edited_at: string | null
        }
        Insert: {
          id?: string
          comment_id: string
          previous_content: string
          edited_at?: string | null
        }
        Update: {
          id?: string
          comment_id?: string
          previous_content?: string
          edited_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comment_edit_history_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_reactions: {
        Row: {
          id: string
          comment_id: string
          user_id: string
          type: string
          created_at: string | null
        }
        Insert: {
          id?: string
          comment_id: string
          user_id: string
          type: string
          created_at?: string | null
        }
        Update: {
          id?: string
          comment_id?: string
          user_id?: string
          type?: string
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comment_reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_reactions_type_fkey"
            columns: ["type"]
            isOneToOne: false
            referencedRelation: "fragment_reaction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comment_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      communities: {
        Row: {
          id: string
          name: string
          display_name: string
          description: string | null
          avatar_url: string | null
          cover_url: string | null
          cover_position: Json | null
          is_nsfw: boolean | null
          rules: Json | null
          join_type: string | null
          join_fee: number | null
          member_count: number | null
          created_by: string | null
          created_at: string | null
          updated_at: string | null
          post_permission: string
          category: string | null
        }
        Insert: {
          id?: string
          name: string
          display_name: string
          description?: string | null
          avatar_url?: string | null
          cover_url?: string | null
          cover_position?: Json | null
          is_nsfw?: boolean | null
          rules?: Json | null
          join_type?: string | null
          join_fee?: number | null
          member_count?: number | null
          created_by?: string | null
          created_at?: string | null
          updated_at?: string | null
          post_permission?: string
          category?: string | null
        }
        Update: {
          id?: string
          name?: string
          display_name?: string
          description?: string | null
          avatar_url?: string | null
          cover_url?: string | null
          cover_position?: Json | null
          is_nsfw?: boolean | null
          rules?: Json | null
          join_type?: string | null
          join_fee?: number | null
          member_count?: number | null
          created_by?: string | null
          created_at?: string | null
          updated_at?: string | null
          post_permission?: string
          category?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "communities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_bans: {
        Row: {
          community_id: string
          user_id: string
          banned_by: string | null
          reason: string | null
          banned_at: string
          expires_at: string | null
        }
        Insert: {
          community_id: string
          user_id: string
          banned_by?: string | null
          reason?: string | null
          banned_at?: string
          expires_at?: string | null
        }
        Update: {
          community_id?: string
          user_id?: string
          banned_by?: string | null
          reason?: string | null
          banned_at?: string
          expires_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_bans_banned_by_fkey"
            columns: ["banned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_bans_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_bans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_join_requests: {
        Row: {
          community_id: string
          user_id: string
          status: string
          message: string | null
          created_at: string
        }
        Insert: {
          community_id: string
          user_id: string
          status?: string
          message?: string | null
          created_at?: string
        }
        Update: {
          community_id?: string
          user_id?: string
          status?: string
          message?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_join_requests_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_join_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          user_id: string
          community_id: string
          role: string | null
          show_in_feed: boolean | null
          joined_at: string | null
        }
        Insert: {
          user_id: string
          community_id: string
          role?: string | null
          show_in_feed?: boolean | null
          joined_at?: string | null
        }
        Update: {
          user_id?: string
          community_id?: string
          role?: string | null
          show_in_feed?: boolean | null
          joined_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_reports: {
        Row: {
          id: string
          community_id: string
          reporter_id: string
          reason: string
          details: string | null
          status: string
          created_at: string
          resolved_at: string | null
          resolved_by: string | null
          admin_notes: string | null
        }
        Insert: {
          id?: string
          community_id: string
          reporter_id: string
          reason: string
          details?: string | null
          status?: string
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Update: {
          id?: string
          community_id?: string
          reporter_id?: string
          reason?: string
          details?: string | null
          status?: string
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_reports_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          user_id: string
          last_read_at: string | null
          joined_at: string | null
          status: string
          left_at: string | null
          invited_by: string | null
        }
        Insert: {
          conversation_id: string
          user_id: string
          last_read_at?: string | null
          joined_at?: string | null
          status?: string
          left_at?: string | null
          invited_by?: string | null
        }
        Update: {
          conversation_id?: string
          user_id?: string
          last_read_at?: string | null
          joined_at?: string | null
          status?: string
          left_at?: string | null
          invited_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          id: string
          title: string | null
          is_group: boolean | null
          last_message_at: string | null
          last_message_preview: string | null
          created_at: string | null
          updated_at: string | null
          is_accepted: boolean
          initiated_by: string | null
        }
        Insert: {
          id?: string
          title?: string | null
          is_group?: boolean | null
          last_message_at?: string | null
          last_message_preview?: string | null
          created_at?: string | null
          updated_at?: string | null
          is_accepted?: boolean
          initiated_by?: string | null
        }
        Update: {
          id?: string
          title?: string | null
          is_group?: boolean | null
          last_message_at?: string | null
          last_message_preview?: string | null
          created_at?: string | null
          updated_at?: string | null
          is_accepted?: boolean
          initiated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      flag_appeals: {
        Row: {
          id: string
          resolution_id: string
          user_id: string
          reason: string
          status: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          review_notes: Json | null
          reviewer_notes: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          resolution_id: string
          user_id: string
          reason: string
          status?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_notes?: Json | null
          reviewer_notes?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          resolution_id?: string
          user_id?: string
          reason?: string
          status?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_notes?: Json | null
          reviewer_notes?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flag_appeals_resolution_id_fkey"
            columns: ["resolution_id"]
            isOneToOne: false
            referencedRelation: "fragment_flag_resolutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flag_appeals_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flag_appeals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          follower_id: string
          following_id: string
          created_at: string | null
        }
        Insert: {
          follower_id: string
          following_id: string
          created_at?: string | null
        }
        Update: {
          follower_id?: string
          following_id?: string
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragment_authors: {
        Row: {
          fragment_id: string
          user_id: string
          created_at: string
        }
        Insert: {
          fragment_id: string
          user_id: string
          created_at?: string
        }
        Update: {
          fragment_id?: string
          user_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fragment_authors_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: true
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_authors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragment_comments: {
        Row: {
          id: string
          fragment_id: string
          user_id: string
          parent_id: string | null
          content: string
          is_edited: boolean | null
          deleted_at: string | null
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: string
          fragment_id: string
          user_id: string
          parent_id?: string | null
          content: string
          is_edited?: boolean | null
          deleted_at?: string | null
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          fragment_id?: string
          user_id?: string
          parent_id?: string | null
          content?: string
          is_edited?: boolean | null
          deleted_at?: string | null
          created_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fragment_comments_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragment_flag_resolutions: {
        Row: {
          id: string
          fragment_id: string
          status: string | null
          action_taken: string | null
          flag_count: number | null
          priority: string | null
          resolved_by: string | null
          resolved_at: string | null
          resolution: string | null
          resolution_notes: Json | null
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: string
          fragment_id: string
          status?: string | null
          action_taken?: string | null
          flag_count?: number | null
          priority?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          resolution?: string | null
          resolution_notes?: Json | null
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          fragment_id?: string
          status?: string | null
          action_taken?: string | null
          flag_count?: number | null
          priority?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          resolution?: string | null
          resolution_notes?: Json | null
          created_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fragment_flag_resolutions_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: true
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_flag_resolutions_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragment_flags: {
        Row: {
          id: string
          reporter_id: string
          fragment_id: string
          reason: string
          details: string | null
          created_at: string | null
          community_id: string | null
          status: string
          resolved_at: string | null
          resolved_by: string | null
          admin_notes: string | null
        }
        Insert: {
          id?: string
          reporter_id: string
          fragment_id: string
          reason: string
          details?: string | null
          created_at?: string | null
          community_id?: string | null
          status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Update: {
          id?: string
          reporter_id?: string
          fragment_id?: string
          reason?: string
          details?: string | null
          created_at?: string | null
          community_id?: string | null
          status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fragment_flags_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_flags_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_flags_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_flags_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragment_reaction_types: {
        Row: {
          id: string
          type: string
          emoji: string | null
          display_order: number | null
          is_active: boolean | null
        }
        Insert: {
          id?: string
          type: string
          emoji?: string | null
          display_order?: number | null
          is_active?: boolean | null
        }
        Update: {
          id?: string
          type?: string
          emoji?: string | null
          display_order?: number | null
          is_active?: boolean | null
        }
        Relationships: []
      }
      fragment_reactions: {
        Row: {
          id: string
          fragment_id: string
          user_id: string
          type: string | null
          created_at: string | null
          reaction_key: string
        }
        Insert: {
          id?: string
          fragment_id: string
          user_id: string
          type?: string | null
          created_at?: string | null
          reaction_key: string
        }
        Update: {
          id?: string
          fragment_id?: string
          user_id?: string
          type?: string | null
          created_at?: string | null
          reaction_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "fragment_reactions_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_reactions_type_fkey"
            columns: ["type"]
            isOneToOne: false
            referencedRelation: "fragment_reaction_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragment_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragments: {
        Row: {
          id: string
          user_id: string
          community_id: string | null
          title: string | null
          content: string
          is_draft: boolean | null
          is_nsfw: boolean | null
          reactions_open: boolean | null
          comments_open: boolean | null
          deleted_at: string | null
          published_at: string | null
          created_at: string | null
          updated_at: string | null
          series_slug: string | null
          series_title: string | null
          series_position: number | null
          visibility: string
          is_anonymous: boolean
          content_warning: string | null
          post_type: string
          story_id: string | null
          chapter_position: number | null
          word_count: number | null
          edited_at: string | null
          allow_reposts: boolean
          quote_of: string | null
          is_sensitive: boolean
          quote_hidden: boolean
          revision: number
          scheduled_for: string | null
          sensitive_confirmed: boolean
          release_failures: number
          announce_pending: boolean
        }
        Insert: {
          id?: string
          user_id: string
          community_id?: string | null
          title?: string | null
          content: string
          is_draft?: boolean | null
          is_nsfw?: boolean | null
          reactions_open?: boolean | null
          comments_open?: boolean | null
          deleted_at?: string | null
          published_at?: string | null
          created_at?: string | null
          updated_at?: string | null
          series_slug?: string | null
          series_title?: string | null
          series_position?: number | null
          visibility?: string
          is_anonymous?: boolean
          content_warning?: string | null
          post_type?: string
          story_id?: string | null
          chapter_position?: number | null
          word_count?: number | null
          edited_at?: string | null
          allow_reposts?: boolean
          quote_of?: string | null
          is_sensitive?: boolean
          quote_hidden?: boolean
          revision?: number
          scheduled_for?: string | null
          sensitive_confirmed?: boolean
          release_failures?: number
          announce_pending?: boolean
        }
        Update: {
          id?: string
          user_id?: string
          community_id?: string | null
          title?: string | null
          content?: string
          is_draft?: boolean | null
          is_nsfw?: boolean | null
          reactions_open?: boolean | null
          comments_open?: boolean | null
          deleted_at?: string | null
          published_at?: string | null
          created_at?: string | null
          updated_at?: string | null
          series_slug?: string | null
          series_title?: string | null
          series_position?: number | null
          visibility?: string
          is_anonymous?: boolean
          content_warning?: string | null
          post_type?: string
          story_id?: string | null
          chapter_position?: number | null
          word_count?: number | null
          edited_at?: string | null
          allow_reposts?: boolean
          quote_of?: string | null
          is_sensitive?: boolean
          quote_hidden?: boolean
          revision?: number
          scheduled_for?: string | null
          sensitive_confirmed?: boolean
          release_failures?: number
          announce_pending?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "fragments_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragments_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fragments_tags: {
        Row: {
          fragment_id: string
          tag_id: string
        }
        Insert: {
          fragment_id: string
          tag_id: string
        }
        Update: {
          fragment_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fragments_tags_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fragments_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      images_moderation: {
        Row: {
          id: string
          image_url: string
          uploaded_by: string | null
          reported_by: string | null
          assigned_to: string | null
          reason: string
          risk_level: string
          status: string
          sightengine_data: Json | null
          admin_notes: string | null
          created_at: string
          updated_at: string
          resolved_at: string | null
          resolved_by: string | null
        }
        Insert: {
          id?: string
          image_url: string
          uploaded_by?: string | null
          reported_by?: string | null
          assigned_to?: string | null
          reason: string
          risk_level?: string
          status?: string
          sightengine_data?: Json | null
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          id?: string
          image_url?: string
          uploaded_by?: string | null
          reported_by?: string | null
          assigned_to?: string | null
          reason?: string
          risk_level?: string
          status?: string
          sightengine_data?: Json | null
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "images_moderation_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "images_moderation_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "images_moderation_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "images_moderation_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          message_id: string
          user_id: string
          emojis: Json | null
          created_at: string | null
          updated_at: string | null
          removed_at: string | null
          id: string
        }
        Insert: {
          message_id: string
          user_id: string
          emojis?: Json | null
          created_at?: string | null
          updated_at?: string | null
          removed_at?: string | null
          id?: string
        }
        Update: {
          message_id?: string
          user_id?: string
          emojis?: Json | null
          created_at?: string | null
          updated_at?: string | null
          removed_at?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reports: {
        Row: {
          id: string
          message_id: string | null
          conversation_id: string
          reporter_id: string | null
          reported_user_id: string | null
          source: string
          reason: string
          details: string | null
          message_content: string | null
          message_type: string | null
          media_url: string | null
          message_created_at: string | null
          risk_level: string
          status: string
          resolved_by: string | null
          resolved_at: string | null
          admin_notes: string | null
          created_at: string
        }
        Insert: {
          id?: string
          message_id?: string | null
          conversation_id: string
          reporter_id?: string | null
          reported_user_id?: string | null
          source?: string
          reason: string
          details?: string | null
          message_content?: string | null
          message_type?: string | null
          media_url?: string | null
          message_created_at?: string | null
          risk_level?: string
          status?: string
          resolved_by?: string | null
          resolved_at?: string | null
          admin_notes?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          message_id?: string | null
          conversation_id?: string
          reporter_id?: string | null
          reported_user_id?: string | null
          source?: string
          reason?: string
          details?: string | null
          message_content?: string | null
          message_type?: string | null
          media_url?: string | null
          message_created_at?: string | null
          risk_level?: string
          status?: string
          resolved_by?: string | null
          resolved_at?: string | null
          admin_notes?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string | null
          content: string | null
          message_type: string | null
          media_url: string | null
          media_type: string | null
          is_deleted: boolean | null
          created_at: string | null
          updated_at: string | null
          media_alt: string | null
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id?: string | null
          content?: string | null
          message_type?: string | null
          media_url?: string | null
          media_type?: string | null
          is_deleted?: boolean | null
          created_at?: string | null
          updated_at?: string | null
          media_alt?: string | null
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string | null
          content?: string | null
          message_type?: string | null
          media_url?: string | null
          media_type?: string | null
          is_deleted?: boolean | null
          created_at?: string | null
          updated_at?: string | null
          media_alt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_audit_log: {
        Row: {
          id: string
          actor_id: string | null
          action: string
          target_type: string | null
          target_id: string | null
          reason: string | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          actor_id?: string | null
          action: string
          target_type?: string | null
          target_id?: string | null
          reason?: string | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          actor_id?: string | null
          action?: string
          target_type?: string | null
          target_id?: string | null
          reason?: string | null
          metadata?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderation_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_history: {
        Row: {
          id: string
          moderator_id: string
          action_type: string
          fragment_id: string | null
          user_id: string | null
          flag_id: string | null
          report_id: string | null
          resolution_id: string | null
          appeal_id: string | null
          action_details: Json
          created_at: string | null
        }
        Insert: {
          id?: string
          moderator_id: string
          action_type: string
          fragment_id?: string | null
          user_id?: string | null
          flag_id?: string | null
          report_id?: string | null
          resolution_id?: string | null
          appeal_id?: string | null
          action_details: Json
          created_at?: string | null
        }
        Update: {
          id?: string
          moderator_id?: string
          action_type?: string
          fragment_id?: string | null
          user_id?: string | null
          flag_id?: string | null
          report_id?: string | null
          resolution_id?: string | null
          appeal_id?: string | null
          action_details?: Json
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "moderation_history_flag_id_fkey"
            columns: ["flag_id"]
            isOneToOne: false
            referencedRelation: "fragment_flags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_history_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_history_moderator_id_fkey"
            columns: ["moderator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_history_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "user_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      muted_conversations: {
        Row: {
          user_id: string
          conversation_id: string
          muted_until: string | null
          created_at: string | null
        }
        Insert: {
          user_id: string
          conversation_id: string
          muted_until?: string | null
          created_at?: string | null
        }
        Update: {
          user_id?: string
          conversation_id?: string
          muted_until?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "muted_conversations_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muted_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      muted_users: {
        Row: {
          muter_id: string
          muted_id: string
          muted_until: string | null
          created_at: string | null
        }
        Insert: {
          muter_id: string
          muted_id: string
          muted_until?: string | null
          created_at?: string | null
        }
        Update: {
          muter_id?: string
          muted_id?: string
          muted_until?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "muted_users_muted_id_fkey"
            columns: ["muted_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muted_users_muter_id_fkey"
            columns: ["muter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      muted_words: {
        Row: {
          id: string
          user_id: string
          phrase: string
          normalized: string | null
          expires_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          phrase: string
          normalized?: string | null
          expires_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          phrase?: string
          normalized?: string | null
          expires_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "muted_words_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          actor_id: string | null
          type: string
          fragment_id: string | null
          comment_id: string | null
          conversation_id: string | null
          read: boolean | null
          expires_at: string | null
          created_at: string | null
          reaction_key: string | null
        }
        Insert: {
          id?: string
          user_id: string
          actor_id?: string | null
          type: string
          fragment_id?: string | null
          comment_id?: string | null
          conversation_id?: string | null
          read?: boolean | null
          expires_at?: string | null
          created_at?: string | null
          reaction_key?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          actor_id?: string | null
          type?: string
          fragment_id?: string | null
          comment_id?: string | null
          conversation_id?: string | null
          read?: boolean | null
          expires_at?: string | null
          created_at?: string | null
          reaction_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      posts_moderation: {
        Row: {
          id: string
          post_id: string
          reported_by: string | null
          assigned_to: string | null
          reason: string
          risk_level: string
          status: string
          admin_notes: string | null
          created_at: string
          updated_at: string
          resolved_at: string | null
          resolved_by: string | null
          community_id: string | null
          comment_id: string | null
        }
        Insert: {
          id?: string
          post_id: string
          reported_by?: string | null
          assigned_to?: string | null
          reason: string
          risk_level?: string
          status?: string
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          community_id?: string | null
          comment_id?: string | null
        }
        Update: {
          id?: string
          post_id?: string
          reported_by?: string | null
          assigned_to?: string | null
          reason?: string
          risk_level?: string
          status?: string
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          community_id?: string | null
          comment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_moderation_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_moderation_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fragment_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_moderation_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_moderation_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_moderation_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_moderation_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_photos: {
        Row: {
          id: string
          user_id: string
          photo_url: string
          display_order: number
          created_at: string | null
          updated_at: string | null
          alt_text: string | null
          photo_key: string | null
        }
        Insert: {
          id?: string
          user_id: string
          photo_url: string
          display_order?: number
          created_at?: string | null
          updated_at?: string | null
          alt_text?: string | null
          photo_key?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          photo_url?: string
          display_order?: number
          created_at?: string | null
          updated_at?: string | null
          alt_text?: string | null
          photo_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_photos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_private: {
        Row: {
          user_id: string
          date_of_birth: string | null
          settings: Json
          stripe_customer_id: string | null
          created_at: string
          updated_at: string
          show_nsfw: boolean
          show_nsfw_changed_at: string | null
          feed_tab: string | null
          welcomed_at: string | null
          reader_theme: string | null
          reader_font: string | null
        }
        Insert: {
          user_id: string
          date_of_birth?: string | null
          settings?: Json
          stripe_customer_id?: string | null
          created_at?: string
          updated_at?: string
          show_nsfw?: boolean
          show_nsfw_changed_at?: string | null
          feed_tab?: string | null
          welcomed_at?: string | null
          reader_theme?: string | null
          reader_font?: string | null
        }
        Update: {
          user_id?: string
          date_of_birth?: string | null
          settings?: Json
          stripe_customer_id?: string | null
          created_at?: string
          updated_at?: string
          show_nsfw?: boolean
          show_nsfw_changed_at?: string | null
          feed_tab?: string | null
          welcomed_at?: string | null
          reader_theme?: string | null
          reader_font?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_private_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          id: string
          username: string
          avatar_url: string | null
          cover_url: string | null
          profile_colour: string | null
          cover_position: Json | null
          bio: string | null
          is_moderator: boolean | null
          is_private: boolean | null
          account_status: string | null
          created_at: string | null
          updated_at: string | null
          is_admin: boolean | null
          is_verified: boolean | null
          suspended_until: string | null
          display_name: string | null
        }
        Insert: {
          id: string
          username: string
          avatar_url?: string | null
          cover_url?: string | null
          profile_colour?: string | null
          cover_position?: Json | null
          bio?: string | null
          is_moderator?: boolean | null
          is_private?: boolean | null
          account_status?: string | null
          created_at?: string | null
          updated_at?: string | null
          is_admin?: boolean | null
          is_verified?: boolean | null
          suspended_until?: string | null
          display_name?: string | null
        }
        Update: {
          id?: string
          username?: string
          avatar_url?: string | null
          cover_url?: string | null
          profile_colour?: string | null
          cover_position?: Json | null
          bio?: string | null
          is_moderator?: boolean | null
          is_private?: boolean | null
          account_status?: string | null
          created_at?: string | null
          updated_at?: string | null
          is_admin?: boolean | null
          is_verified?: boolean | null
          suspended_until?: string | null
          display_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_moderation: {
        Row: {
          id: string
          reported_user_id: string
          reported_by: string | null
          assigned_to: string | null
          reason: string
          risk_level: string
          status: string
          admin_notes: string | null
          created_at: string
          updated_at: string
          resolved_at: string | null
          resolved_by: string | null
        }
        Insert: {
          id?: string
          reported_user_id: string
          reported_by?: string | null
          assigned_to?: string | null
          reason: string
          risk_level?: string
          status?: string
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          id?: string
          reported_user_id?: string
          reported_by?: string | null
          assigned_to?: string | null
          reason?: string
          risk_level?: string
          status?: string
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_moderation_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_moderation_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_moderation_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_moderation_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_delivery_state: {
        Row: {
          user_id: string
          last_sent_at: string | null
          last_priority_sent_at: string | null
        }
        Insert: {
          user_id: string
          last_sent_at?: string | null
          last_priority_sent_at?: string | null
        }
        Update: {
          user_id?: string
          last_sent_at?: string | null
          last_priority_sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_delivery_state_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_outbox: {
        Row: {
          id: string
          user_id: string
          category: string
          title: string
          body: string
          url: string
          tag: string | null
          priority: boolean
          dedupe_key: string | null
          created_at: string
          sent_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          category: string
          title: string
          body?: string
          url?: string
          tag?: string | null
          priority?: boolean
          dedupe_key?: string | null
          created_at?: string
          sent_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          category?: string
          title?: string
          body?: string
          url?: string
          tag?: string | null
          priority?: boolean
          dedupe_key?: string | null
          created_at?: string
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_outbox_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tickets: {
        Row: {
          ticket_id: string
          user_id: string
          token: string
          created_at: string
        }
        Insert: {
          ticket_id: string
          user_id: string
          token: string
          created_at?: string
        }
        Update: {
          ticket_id?: string
          user_id?: string
          token?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          id: string
          user_id: string
          token: string
          platform: string
          created_at: string | null
          last_used_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          token: string
          platform?: string
          created_at?: string | null
          last_used_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          token?: string
          platform?: string
          created_at?: string | null
          last_used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      report_appeals: {
        Row: {
          id: string
          resolution_id: string
          user_id: string
          reason: string
          status: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          review_notes: Json | null
          reviewer_notes: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          resolution_id: string
          user_id: string
          reason: string
          status?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_notes?: Json | null
          reviewer_notes?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          resolution_id?: string
          user_id?: string
          reason?: string
          status?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          review_notes?: Json | null
          reviewer_notes?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_appeals_resolution_id_fkey"
            columns: ["resolution_id"]
            isOneToOne: false
            referencedRelation: "user_report_resolutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_appeals_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_appeals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reposts: {
        Row: {
          id: string
          user_id: string
          original_fragment_id: string
          comment: string | null
          created_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          original_fragment_id: string
          comment?: string | null
          created_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          original_fragment_id?: string
          comment?: string | null
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reposts_original_fragment_id_fkey"
            columns: ["original_fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reposts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pinned_posts: {
        Row: {
          user_id: string
          fragment_id: string
          pinned_at: string
        }
        Insert: {
          user_id: string
          fragment_id: string
          pinned_at?: string
        }
        Update: {
          user_id?: string
          fragment_id?: string
          pinned_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pinned_posts_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pinned_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_collection_items: {
        Row: {
          collection_id: string
          user_id: string
          fragment_id: string
          created_at: string
        }
        Insert: {
          collection_id: string
          user_id: string
          fragment_id: string
          created_at?: string
        }
        Update: {
          collection_id?: string
          user_id?: string
          fragment_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_collection_items_collection_fkey"
            columns: ["collection_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saved_collections"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "saved_collection_items_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_collection_items_saved_fkey"
            columns: ["user_id", "fragment_id"]
            isOneToOne: false
            referencedRelation: "saved_fragments"
            referencedColumns: ["user_id", "fragment_id"]
          },
        ]
      }
      saved_collections: {
        Row: {
          id: string
          user_id: string
          name: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_collections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_fragments: {
        Row: {
          user_id: string
          fragment_id: string
          created_at: string | null
        }
        Insert: {
          user_id: string
          fragment_id: string
          created_at?: string | null
        }
        Update: {
          user_id?: string
          fragment_id?: string
          created_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saved_fragments_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_fragments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      series_follows: {
        Row: {
          user_id: string
          author_id: string
          series_slug: string
          created_at: string
        }
        Insert: {
          user_id: string
          author_id: string
          series_slug: string
          created_at?: string
        }
        Update: {
          user_id?: string
          author_id?: string
          series_slug?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "series_follows_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "series_follows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_alerts: {
        Row: {
          dedupe_key: string
          title: string
          created_at: string
        }
        Insert: {
          dedupe_key: string
          title: string
          created_at?: string
        }
        Update: {
          dedupe_key?: string
          title?: string
          created_at?: string
        }
        Relationships: []
      }
      stories: {
        Row: {
          id: string
          user_id: string
          title: string
          blurb: string | null
          cover_url: string | null
          status: string
          is_nsfw: boolean
          content_warning: string | null
          community_id: string | null
          read_count: number
          legacy_series_slug: string | null
          created_at: string
          updated_at: string
          cover_alt: string | null
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          blurb?: string | null
          cover_url?: string | null
          status?: string
          is_nsfw?: boolean
          content_warning?: string | null
          community_id?: string | null
          read_count?: number
          legacy_series_slug?: string | null
          created_at?: string
          updated_at?: string
          cover_alt?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          blurb?: string | null
          cover_url?: string | null
          status?: string
          is_nsfw?: boolean
          content_warning?: string | null
          community_id?: string | null
          read_count?: number
          legacy_series_slug?: string | null
          created_at?: string
          updated_at?: string
          cover_alt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stories_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_chapter_reads: {
        Row: {
          user_id: string
          fragment_id: string
          story_id: string
          read_at: string
        }
        Insert: {
          user_id: string
          fragment_id: string
          story_id: string
          read_at?: string
        }
        Update: {
          user_id?: string
          fragment_id?: string
          story_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_chapter_reads_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_chapter_reads_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_chapter_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_follows: {
        Row: {
          user_id: string
          story_id: string
          created_at: string
        }
        Insert: {
          user_id: string
          story_id: string
          created_at?: string
        }
        Update: {
          user_id?: string
          story_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_follows_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_follows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_progress: {
        Row: {
          user_id: string
          story_id: string
          fragment_id: string | null
          position: number
          updated_at: string
        }
        Insert: {
          user_id: string
          story_id: string
          fragment_id?: string | null
          position?: number
          updated_at?: string
        }
        Update: {
          user_id?: string
          story_id?: string
          fragment_id?: string | null
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_progress_fragment_id_fkey"
            columns: ["fragment_id"]
            isOneToOne: false
            referencedRelation: "fragments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_progress_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_packages: {
        Row: {
          id: string
          name: string
          display_name: string
          description: string | null
          price_aud_cents: number
          max_photos: number | null
          features: Json | null
          is_active: boolean | null
          display_order: number | null
          created_at: string | null
          updated_at: string | null
          stripe_price_id: string | null
        }
        Insert: {
          id?: string
          name: string
          display_name: string
          description?: string | null
          price_aud_cents?: number
          max_photos?: number | null
          features?: Json | null
          is_active?: boolean | null
          display_order?: number | null
          created_at?: string | null
          updated_at?: string | null
          stripe_price_id?: string | null
        }
        Update: {
          id?: string
          name?: string
          display_name?: string
          description?: string | null
          price_aud_cents?: number
          max_photos?: number | null
          features?: Json | null
          is_active?: boolean | null
          display_order?: number | null
          created_at?: string | null
          updated_at?: string | null
          stripe_price_id?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          id: string
          profile_id: string
          package_id: string | null
          status: string | null
          current_period_start: string | null
          current_period_end: string | null
          cancel_at: string | null
          cancelled_at: string | null
          created_at: string | null
          updated_at: string | null
          stripe_subscription_id: string | null
          stripe_checkout_id: string | null
        }
        Insert: {
          id?: string
          profile_id: string
          package_id?: string | null
          status?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at?: string | null
          cancelled_at?: string | null
          created_at?: string | null
          updated_at?: string | null
          stripe_subscription_id?: string | null
          stripe_checkout_id?: string | null
        }
        Update: {
          id?: string
          profile_id?: string
          package_id?: string | null
          status?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at?: string | null
          cancelled_at?: string | null
          created_at?: string | null
          updated_at?: string | null
          stripe_subscription_id?: string | null
          stripe_checkout_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "subscription_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          id: string
          tag: string
          usage_count: number | null
          created_at: string | null
          colour: string | null
          slug: string
          category: string | null
          is_sensitive: boolean
          description: string | null
        }
        Insert: {
          id?: string
          tag: string
          usage_count?: number | null
          created_at?: string | null
          colour?: string | null
          slug: string
          category?: string | null
          is_sensitive?: boolean
          description?: string | null
        }
        Update: {
          id?: string
          tag?: string
          usage_count?: number | null
          created_at?: string | null
          colour?: string | null
          slug?: string
          category?: string | null
          is_sensitive?: boolean
          description?: string | null
        }
        Relationships: []
      }
      terms_acceptances: {
        Row: {
          id: string
          user_id: string
          terms_version: string
          privacy_version: string
          accepted_at: string
        }
        Insert: {
          id?: string
          user_id: string
          terms_version: string
          privacy_version: string
          accepted_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          terms_version?: string
          privacy_version?: string
          accepted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "terms_acceptances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_activity_days: {
        Row: {
          user_id: string
          day: string
        }
        Insert: {
          user_id: string
          day: string
        }
        Update: {
          user_id?: string
          day?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_activity_days_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_report_resolutions: {
        Row: {
          id: string
          reported_user_id: string
          status: string | null
          action_taken: string | null
          report_count: number | null
          priority: string | null
          resolved_by: string | null
          resolved_at: string | null
          resolution: string | null
          resolution_notes: Json | null
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: string
          reported_user_id: string
          status?: string | null
          action_taken?: string | null
          report_count?: number | null
          priority?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          resolution?: string | null
          resolution_notes?: Json | null
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          reported_user_id?: string
          status?: string | null
          action_taken?: string | null
          report_count?: number | null
          priority?: string | null
          resolved_by?: string | null
          resolved_at?: string | null
          resolution?: string | null
          resolution_notes?: Json | null
          created_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_report_resolutions_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_report_resolutions_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_reports: {
        Row: {
          id: string
          reporter_id: string
          reported_user_id: string
          reason: string
          details: string | null
          created_at: string | null
          status: string
          resolved_at: string | null
          resolved_by: string | null
          admin_notes: string | null
        }
        Insert: {
          id?: string
          reporter_id: string
          reported_user_id: string
          reason: string
          details?: string | null
          created_at?: string | null
          status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Update: {
          id?: string
          reporter_id?: string
          reported_user_id?: string
          reason?: string
          details?: string | null
          created_at?: string | null
          status?: string
          resolved_at?: string | null
          resolved_by?: string | null
          admin_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_warnings: {
        Row: {
          id: string
          user_id: string
          issued_by: string | null
          reason: string
          source_kind: string | null
          source_id: string | null
          created_at: string
          acknowledged_at: string | null
          rule: string | null
          rule_source: string | null
          community_id: string | null
          note: string | null
        }
        Insert: {
          id?: string
          user_id: string
          issued_by?: string | null
          reason: string
          source_kind?: string | null
          source_id?: string | null
          created_at?: string
          acknowledged_at?: string | null
          rule?: string | null
          rule_source?: string | null
          community_id?: string | null
          note?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          issued_by?: string | null
          reason?: string
          source_kind?: string | null
          source_id?: string | null
          created_at?: string
          acknowledged_at?: string | null
          rule?: string | null
          rule_source?: string | null
          community_id?: string | null
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_warnings_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_warnings_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_warnings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      moderation_report_items: {
        Row: {
          kind: string | null
          id: string | null
          created_at: string | null
          resolved_at: string | null
          is_open: boolean | null
        }
        Relationships: []
      }
      tag_count_discrepancies: {
        Row: {
          id: string | null
          tag: string | null
          stored_count: number | null
          actual_count: number | null
          difference: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_terms: {
        Args: {
          p_terms_version: string
          p_privacy_version: string
        }
        Returns: string
      }
      accept_terms_as: {
        Args: {
          p_actor: string
          p_terms_version: string
          p_privacy_version: string
        }
        Returns: string
      }
      accounts_sharing_device: {
        Args: {
          p_user_id: string
        }
        Returns: Json[]
      }
      act_as: {
        Args: {
          p_actor: string
        }
        Returns: undefined
      }
      admin_find_users_by_email: {
        Args: {
          p_query: string
        }
        Returns: Json[]
      }
      admin_headline_stats: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      anonymous_user_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      app_hides_nsfw: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_react_to_message: {
        Args: {
          p_message_id: string
        }
        Returns: boolean
      }
      claim_push_slot: {
        Args: {
          p_user_id: string
          p_priority: boolean
          p_gap: string
        }
        Returns: boolean
      }
      comment_like_summaries: {
        Args: {
          p_comment_ids: string[]
        }
        Returns: Json[]
      }
      community_reaction_count: {
        Args: {
          p_community_id: string
        }
        Returns: number
      }
      community_role: {
        Args: {
          p_community_id: string
        }
        Returns: string
      }
      conversation_auto_accepts: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      create_notification: {
        Args: {
          p_user_id: string
          p_type: string
          p_fragment_id: string
          p_comment_id: string
          p_conversation_id: string
        }
        Returns: string
      }
      create_notification_as: {
        Args: {
          p_actor: string
          p_user_id: string
          p_type: string
          p_fragment_id: string
          p_comment_id: string
          p_conversation_id: string
        }
        Returns: string
      }
      discover_score: {
        Args: {
          p_reactions: number
          p_comments: number
          p_published_at: string
          p_as_of: string
        }
        Returns: number
      }
      feed_discover: {
        Args: {
          p_as_of: string
          p_after_score: number
          p_after_id: string
          p_limit: number
        }
        Returns: Json[]
      }
      feed_following: {
        Args: {
          p_before_published_at: string
          p_before_id: string
          p_limit: number
        }
        Returns: Json[]
      }
      feed_following_items: {
        Args: {
          p_before_at: string
          p_before_id: string
          p_limit: number
        }
        Returns: Json[]
      }
      feed_hot_visible: {
        Args: {
          p_ids: string[]
        }
        Returns: string[]
      }
      follow_counts: {
        Args: {
          p_user_id: string
        }
        Returns: Json[]
      }
      follow_people: {
        Args: {
          p_user_id: string
          p_which: string
          p_limit: number
        }
        Returns: Json[]
      }
      fragment_comment_stats: {
        Args: {
          p_fragment_ids: string[]
        }
        Returns: Json[]
      }
      fragment_is_nsfw: {
        Args: {
          p_fragment_id: string
        }
        Returns: boolean
      }
      fragment_is_repostable: {
        Args: {
          p_fragment_id: string
        }
        Returns: boolean
      }
      fragment_people: {
        Args: {
          p_fragment_id: string
          p_tab: string
          p_before_at: string
          p_before_user: string
          p_limit: number
        }
        Returns: Json[]
      }
      fragment_people_all: {
        Args: {
          p_fragment_id: string
          p_tab: string
        }
        Returns: Json[]
      }
      fragment_people_counts: {
        Args: {
          p_fragment_id: string
        }
        Returns: Json
      }
      fragment_post_extras: {
        Args: {
          p_fragment_ids: string[]
        }
        Returns: Json[]
      }
      fragment_reaction_summaries: {
        Args: {
          p_fragment_ids: string[]
        }
        Returns: Json[]
      }
      fragment_visible_to: {
        Args: {
          p_fragment_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      fragments_under_review: {
        Args: {
          p_ids: string[]
        }
        Returns: string[]
      }
      fragments_with_muted_words: {
        Args: {
          p_ids: string[]
        }
        Returns: string[]
      }
      get_allow_messages: {
        Args: {
          p_user_id: string
        }
        Returns: string
      }
      get_my_group_requests: {
        Args: Record<PropertyKey, never>
        Returns: Json[]
      }
      get_repeat_blocked_dm_senders: {
        Args: {
          p_threshold: number
          p_window: string
        }
        Returns: Json[]
      }
      has_left_conversation: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      hot_candidates: {
        Args: {
          p_as_of: string
          p_limit: number
        }
        Returns: Json[]
      }
      hot_score: {
        Args: {
          p_reactions: number
          p_comments: number
          p_published_at: string
          p_as_of: string
        }
        Returns: number
      }
      html_word_count: {
        Args: {
          p_html: string
        }
        Returns: number
      }
      invite_to_group: {
        Args: {
          p_conversation_id: string
          p_user_id: string
        }
        Returns: string
      }
      invite_to_group_as: {
        Args: {
          p_actor: string
          p_conversation_id: string
          p_user_id: string
        }
        Returns: string
      }
      is_active_conversation_participant: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      is_community_creator: {
        Args: {
          p_community_id: string
        }
        Returns: boolean
      }
      is_conversation_initiator: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      is_conversation_participant: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      is_empty_conversation_of_caller: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      is_reaction_key: {
        Args: {
          p_key: string
        }
        Returns: boolean
      }
      is_site_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_site_staff: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_supporter: {
        Args: {
          p_id: string
        }
        Returns: boolean
      }
      leave_group: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      leave_group_as: {
        Args: {
          p_actor: string
          p_conversation_id: string
        }
        Returns: boolean
      }
      lift_expired_suspensions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      message_permission: {
        Args: {
          p_user_id: string
        }
        Returns: string
      }
      muted_text_normalize: {
        Args: {
          p_text: string
        }
        Returns: string
      }
      muted_word_hit_for: {
        Args: {
          p_user: string
          p_fragment_id: string
          p_comment_id: string
        }
        Returns: boolean
      }
      muted_words_match: {
        Args: {
          p_normalized: string
          p_words: string[]
        }
        Returns: boolean
      }
      my_reacted_posts: {
        Args: {
          p_before_at: string
          p_before_id: string
          p_limit: number
        }
        Returns: Json[]
      }
      my_recent_message_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      note_release_failure: {
        Args: {
          p_id: string
          p_revision: number
        }
        Returns: number
      }
      notification_hits_muted_word: {
        Args: {
          p_notification_id: string
        }
        Returns: boolean
      }
      notify_mentions: {
        Args: {
          p_actor: string
          p_fragment_id: string
          p_comment_id: string
          p_usernames: string[]
        }
        Returns: string[]
      }
      profile_community_roles: {
        Args: {
          p_user_id: string
        }
        Returns: Json[]
      }
      profile_reacted_posts: {
        Args: {
          p_user_id: string
          p_before_at: string
          p_before_id: string
          p_limit: number
        }
        Returns: Json[]
      }
      profile_visible_to_viewer: {
        Args: {
          p_user_id: string
        }
        Returns: boolean
      }
      purge_blocked_dm_text: {
        Args: {
          p_older_than: string
        }
        Returns: number
      }
      react_to_fragment_as: {
        Args: {
          p_actor: string
          p_fragment_id: string
          p_reaction: string
        }
        Returns: Json[]
      }
      reacted_posts_shown: {
        Args: {
          p_user_id: string
        }
        Returns: boolean
      }
      reaction_fits_sensitive: {
        Args: {
          p_key: string
        }
        Returns: boolean
      }
      reaction_group: {
        Args: {
          p_key: string
        }
        Returns: string
      }
      reaction_keys: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      record_account_device: {
        Args: {
          p_device_hash: string
          p_user_id: string
        }
        Returns: undefined
      }
      account_is_restricted: {
        Args: {
          p_status: string
          p_until: string
        }
        Returns: boolean
      }
      due_scheduled_posts: {
        Args: {
          p_limit: number
        }
        Returns: {
          id: string
          user_id: string
          title: string
          content: string
          revision: number
        }[]
      }
      end_plus_grants: {
        Args: {
          p_target_id: string
        }
        Returns: number
      }
      grant_plus: {
        Args: {
          p_actor_id: string
          p_target_id: string
          p_until: string | null
          p_reason: string | null
        }
        Returns: string
      }
      pin_post: {
        Args: {
          p_user_id: string
          p_fragment_id: string
        }
        Returns: string
      }
      remove_plus: {
        Args: {
          p_actor_id: string
          p_target_id: string
          p_reason: string | null
        }
        Returns: boolean
      }
      story_stats: {
        Args: {
          p_story_id: string
          p_user_id: string
        }
        Returns: Json
      }
      unschedule_posts_of: {
        Args: {
          p_actor_id: string
          p_target_id: string
          p_reason: string | null
        }
        Returns: number
      }
      release_scheduled_post: {
        Args: {
          p_id: string
          p_revision: number
          p_crisis: boolean
        }
        Returns: string
      }
      remove_flagged_image: {
        Args: {
          p_actor_id: string
          p_flag_id: string
          p_note: string
        }
        Returns: Json
      }
      reorder_profile_photos: {
        Args: {
          p_ids: string[]
        }
        Returns: undefined
      }
      reorder_profile_photos_as: {
        Args: {
          p_actor: string
          p_ids: string[]
        }
        Returns: undefined
      }
      reorder_story_chapters: {
        Args: {
          p_story_id: string
          p_chapter_ids: string[]
        }
        Returns: undefined
      }
      report_message: {
        Args: {
          p_message_id: string
          p_reason: string
          p_details: string
        }
        Returns: string
      }
      report_message_as: {
        Args: {
          p_actor: string
          p_message_id: string
          p_reason: string
          p_details: string
        }
        Returns: string
      }
      review_blocked_dms: {
        Args: {
          p_sender_id: string
        }
        Returns: number
      }
      review_blocked_dms_as: {
        Args: {
          p_actor: string
          p_sender_id: string
        }
        Returns: number
      }
      set_account_status: {
        Args: {
          p_actor_id: string
          p_target_id: string
          p_status: string
          p_reason: string
          p_action: string
          p_metadata: Json
          p_until: string
        }
        Returns: undefined
      }
      set_fragment_reaction: {
        Args: {
          p_fragment_id: string
          p_reaction: string
        }
        Returns: string
      }
      set_fragment_reaction_as: {
        Args: {
          p_actor: string
          p_fragment_id: string
          p_reaction: string
        }
        Returns: string
      }
      settings_key_is_server_only: {
        Args: {
          p_key: string
        }
        Returns: boolean
      }
      start_conversation_as: {
        Args: {
          p_actor: string
          p_user_ids: string[]
          p_is_group: boolean
          p_title: string
        }
        Returns: string
      }
      supporter_ids: {
        Args: {
          p_ids: string[]
        }
        Returns: string[]
      }
      take_pending_pushes: {
        Args: {
          p_user_id: string
        }
        Returns: string[]
      }
      touch_activity: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      touch_activity_as: {
        Args: {
          p_actor: string
        }
        Returns: undefined
      }
      viewer_blocks_either: {
        Args: {
          p_user_id: string
        }
        Returns: boolean
      }
      viewer_can_see_fragment: {
        Args: {
          p_fragment_id: string
        }
        Returns: boolean
      }
      viewer_filtered_tag_ids: {
        Args: {
          p_include_muted: boolean
        }
        Returns: string[]
      }
      viewer_muted_words: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      viewer_mutes: {
        Args: {
          p_user_id: string
        }
        Returns: boolean
      }
      viewer_shows_nsfw: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      welcome_communities: {
        Args: {
          p_limit: number
        }
        Returns: Json[]
      }
      welcome_people: {
        Args: {
          p_limit: number
        }
        Returns: Json[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
