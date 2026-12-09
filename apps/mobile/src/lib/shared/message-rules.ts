// Copied from the web app (ostracon/src/lib/messages/message-rules.ts). Keep in step with it.
/**
 * Pure rules for direct messages. No imports, so `node --test` can run the
 * tests in message-rules.test.ts without the Next.js toolchain.
 */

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
};

export type ValidatedMessage = {
  content: string | null;
  messageType: SendableMessageType;
  mediaUrl: string | null;
  mediaType: string | null;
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
 * True when `url` is one of this user's own uploads under
 * `<r2PublicUrl>/<bucket>/<prefix>/<userId>/` (bucket defaults to
 * ostracon-images).
 */
export function isOwnUpload(
  url: string,
  r2PublicUrl: string,
  prefix: string,
  userId: string,
  bucket: string = "ostracon-images",
): boolean {
  if (!r2PublicUrl || !userId) return false;
  let parsed: URL;
  let base: URL;
  try {
    parsed = new URL(url);
    base = new URL(r2PublicUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (parsed.origin !== base.origin) return false;
  if (parsed.search || parsed.hash || parsed.username || parsed.password) {
    return false;
  }
  // Compare decoded paths so %2e%2e and similar can't climb out of the prefix.
  let path: string;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }
  if (path.includes("..") || path.includes("\\")) return false;
  const basePath = base.pathname.replace(/\/+$/, "");
  const expected = `${basePath}/${bucket}/${prefix}/${userId}/`;
  return path.startsWith(expected) && path.length > expected.length;
}

/**
 * True when `url` is the user's own avatar, cover or profile photo upload:
 * the images /api/moderation/check-image is for.
 */
export function isOwnProfileImageUpload(
  url: string,
  r2PublicUrl: string,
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
  ctx: { userId: string; r2PublicUrl: string },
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

  return {
    ok: true,
    message: {
      content,
      messageType: type,
      mediaUrl,
      mediaType: MEDIA_TYPES[type],
    },
  };
}
