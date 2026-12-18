/**
 * Types and names of the JSON API (docs/api.md) that both the web's routes
 * and the app's client use. Import-free (types aside) for `node --test`.
 */

import type { ReactionSummary } from "./reactions.ts";

/** Standard action result for mutations */
export type ActionResult<T = null> = {
  success: boolean;
  error?: string;
  data?: T;
};

/** Paginated list response */
export type PaginatedResult<T> = {
  items: T[];
  hasMore: boolean;
  nextPage?: number;
};

/** Common entity shapes used across the app */

export type PublicProfile = {
  id: string;
  username: string;
  avatar_url: string | null;
  bio: string | null;
  is_verified: boolean;
  is_moderator: boolean;
  is_admin: boolean;
};

export type PostSummary = {
  id: string;
  user_id: string;
  title: string | null;
  content: string;
  is_nsfw: boolean;
  /** Support and Relate reactions only, no reposts or quotes, not in Hot (F.32). */
  is_sensitive: boolean;
  /** Also true while it's scheduled, until it's released. */
  is_draft: boolean;
  comments_open: boolean;
  reactions_open: boolean;
  published_at: string | null;
  community_id: string | null;
  author: {
    username: string;
    avatar_url: string | null;
  };
  community?: {
    name: string;
  } | null;
  reactions: ReactionSummary;
  commentCount: number;
  repostCount: number;
  userCommented: boolean;
  userReposted: boolean;
};

export type ConversationSummary = {
  id: string;
  title: string | null;
  is_group: boolean;
  last_message_at: string | null;
  last_message_preview: string | null;
  participants: PublicProfile[];
  unread: boolean;
};

export type NotificationItem = {
  id: string;
  type: string;
  actor: PublicProfile | null;
  fragment_id: string | null;
  comment_id: string | null;
  read: boolean;
  created_at: string;
};

export type SubscriptionPlan = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  price_aud_cents: number;
  stripe_price_id: string | null;
  features: Record<string, unknown> | null;
};

/** Which client is calling (api.md › Which client). */
export const CLIENT_HEADER = "X-Ostracon-Client";

/** The values the native apps send in CLIENT_HEADER. */
export const APP_CLIENTS = ["ios", "android"] as const;
export type ClientName = (typeof APP_CLIENTS)[number];

/** Refusals that mean the account gate is out of date (api.md › Account rules). */
export const ACCOUNT_GATE_CODES = ["suspended", "banned", "deactivated", "setup_required", "age_restricted"] as const;
export type AccountGateCode = (typeof ACCOUNT_GATE_CODES)[number];

/** Every account refusal code: the gate's, plus the two the person can resolve in place. */
export type ApiAccessCode = AccountGateCode | "mfa_required" | "terms_required";

/** The 403 body of an account refusal. */
export type ApiAccessDenial = {
  status: 403;
  code: ApiAccessCode;
  error: string;
  /** For a timed suspension: when it ends. */
  suspendedUntil?: string;
  /** terms_required: the versions to accept, and the route that accepts them. */
  termsVersion?: string;
  privacyVersion?: string;
  acceptAt?: string;
};

/** Where the native apps accept the current Terms. */
export const TERMS_ACCEPT_PATH = "/api/account/terms";

/** A write that may have contained self-harm language (posts, comments, messages). */
export type CrisisFlag = { showCrisisResources?: boolean };
