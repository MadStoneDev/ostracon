/**
 * Pure rules for direct messages, for both apps and `node --test`
 * (packages/shared/test/message-rules.test.mjs).
 */

import { normaliseAltText } from "./uploads.ts";
import { parseR2PublicUrl, type R2BucketName, type R2PublicBases } from "./r2-urls.ts";

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_REPORT_DETAILS_LENGTH = 1000;

/** The R2 key prefixes /api/upload accepts. */
export const UPLOAD_PREFIXES = [
  "avatars",
  "covers",
  "photos",
  "messages",
  "voice",
  "story-covers",
] as const;

/** Prefix for DM images: these are moderated before they are stored. */
export const DM_IMAGE_PREFIX = "messages";
export const DM_VOICE_PREFIX = "voice";
/** Prefix for story covers: also moderated before they are stored. */
export const STORY_COVER_PREFIX = "story-covers";

export const MESSAGE_REPORT_REASONS = [
  { value: "harassment", label: "Harassment or bullying" },
  { value: "threat", label: "Threats or violence" },
  { value: "sexual", label: "Unwanted sexual content" },
  { value: "self_harm", label: "Self-harm or suicide" },
  { value: "spam", label: "Spam or scam" },
  { value: "privacy", label: "Sharing private information" },
  { value: "underage", label: "This person appears to be under 21" },
  { value: "other", label: "Something else" },
] as const;

export type MessageReportReason =
  (typeof MESSAGE_REPORT_REASONS)[number]["value"];

export function isMessageReportReason(
  value: unknown,
): value is MessageReportReason {
  return MESSAGE_REPORT_REASONS.some((r) => r.value === value);
}

export type SendableMessageType = "text" | "image" | "gif" | "voice";

export type OutgoingMessageInput = {
  content: string | null | undefined;
  messageType: string;
  mediaUrl?: string | null;
  /** An image's description (alt text); images only. */
  mediaAlt?: string | null;
};

export type ValidatedMessage = {
  content: string | null;
  messageType: SendableMessageType;
  mediaUrl: string | null;
  mediaType: string | null;
  /** Images only; null otherwise. */
  mediaAlt?: string | null;
};

export type ValidationResult =
  | { ok: true; message: ValidatedMessage }
  | { ok: false; error: string };

const MEDIA_TYPES: Record<Exclude<SendableMessageType, "text">, string> = {
  image: "image/jpeg",
  gif: "image/gif",
  voice: "audio/mpeg",
};

/** True when `prefix` is an allowed /api/upload key prefix (or empty). */
export function isAllowedUploadPrefix(prefix: string): boolean {
  return (
    prefix === "" ||
    (UPLOAD_PREFIXES as readonly string[]).includes(prefix)
  );
}

/**
 * True when `url` is one of this user's own uploads: object
 * `<prefix>/<userId>/…` in `bucket` (default ostracon-images), at the
 * bucket's public URL (src/r2-urls.ts). No query string or fragment.
 */
export function isOwnUpload(
  url: string,
  r2PublicUrl: R2PublicBases,
  prefix: string,
  userId: string,
  bucket: R2BucketName = "ostracon-images",
): boolean {
  if (!userId || !prefix) return false;
  const parsed = parseR2PublicUrl(url, r2PublicUrl, { allowQuery: false });
  if (!parsed || parsed.bucket !== bucket) return false;
  const expected = `${prefix}/${userId}/`;
  return parsed.key.startsWith(expected) && parsed.key.length > expected.length;
}

/**
 * True when `url` is the user's own avatar, cover or profile photo upload:
 * the images /api/moderation/check-image is for.
 */
export function isOwnProfileImageUpload(
  url: string,
  r2PublicUrl: R2PublicBases,
  userId: string,
): boolean {
  return (["ostracon-avatars", "ostracon-images"] as const).some((bucket) =>
    (["avatars", "covers", "photos"] as const).some((prefix) =>
      isOwnUpload(url, r2PublicUrl, prefix, userId, bucket),
    ),
  );
}

/** True for a Giphy-hosted https URL (what the GIF picker returns). */
export function isGiphyUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "giphy.com" || parsed.hostname.endsWith(".giphy.com"))
    );
  } catch {
    return false;
  }
}

/**
 * Check and normalise a message before it is inserted. Media URLs must be the
 * sender's own moderated upload (images), the sender's own voice upload, or a
 * Giphy GIF. The media type is derived here, never taken from the client.
 */
export function validateOutgoingMessage(
  input: OutgoingMessageInput,
  ctx: { userId: string; r2PublicUrl: R2PublicBases },
): ValidationResult {
  const type = input.messageType;
  if (type !== "text" && type !== "image" && type !== "gif" && type !== "voice") {
    return { ok: false, error: "Unsupported message type" };
  }

  const content =
    typeof input.content === "string" && input.content.trim() !== ""
      ? input.content.trim()
      : null;

  if (content && content.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or less`,
    };
  }

  if (type === "text") {
    if (!content) return { ok: false, error: "Message is empty" };
    if (input.mediaUrl) {
      return { ok: false, error: "Text messages can't carry media" };
    }
    return {
      ok: true,
      message: { content, messageType: "text", mediaUrl: null, mediaType: null },
    };
  }

  const mediaUrl = typeof input.mediaUrl === "string" ? input.mediaUrl : "";
  if (!mediaUrl) return { ok: false, error: "Attachment is missing" };

  const allowed =
    type === "image"
      ? isOwnUpload(mediaUrl, ctx.r2PublicUrl, DM_IMAGE_PREFIX, ctx.userId)
      : type === "voice"
        ? isOwnUpload(mediaUrl, ctx.r2PublicUrl, DM_VOICE_PREFIX, ctx.userId)
        : isGiphyUrl(mediaUrl);

  if (!allowed) return { ok: false, error: "Attachment not allowed" };

  const alt = type === "image" ? normaliseAltText(input.mediaAlt) : ({ ok: true, value: null } as const);
  if (!alt.ok) return { ok: false, error: alt.error };
  const mediaAlt = alt.value;

  return {
    ok: true,
    message: {
      content,
      messageType: type,
      mediaUrl,
      mediaType: MEDIA_TYPES[type],
      mediaAlt,
    },
  };
}
