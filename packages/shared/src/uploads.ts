/**
 * Uploads through POST /api/upload: what can be sent, where it goes, and
 * what to tell the person when it fails. The route checks everything again;
 * the apps use the same rules to refuse early and to word the error.
 * Pure, for both apps and `node --test`.
 */

import type { R2BucketName } from "./r2-urls.ts";

/** Largest file the route takes (also below the proxy's 10 MB body buffer). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "10 MB";

export const IMAGE_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
/** Voice notes: MP3 and WebM from the web, AAC in MP4/M4A from the app. */
export const AUDIO_UPLOAD_TYPES = ["audio/mpeg", "audio/webm", "audio/mp4", "audio/x-m4a", "audio/aac"] as const;

/** What an upload is for. Each has its bucket and key prefix. */
export type UploadKind = "avatar" | "cover" | "photo" | "message-image" | "voice" | "story-cover";

export const UPLOAD_TARGETS: Record<UploadKind, { bucket: R2BucketName; prefix: string; media: "image" | "audio" }> = {
  avatar: { bucket: "ostracon-avatars", prefix: "avatars", media: "image" },
  cover: { bucket: "ostracon-images", prefix: "covers", media: "image" },
  photo: { bucket: "ostracon-images", prefix: "photos", media: "image" },
  "message-image": { bucket: "ostracon-images", prefix: "messages", media: "image" },
  voice: { bucket: "ostracon-images", prefix: "voice", media: "audio" },
  "story-cover": { bucket: "ostracon-images", prefix: "story-covers", media: "image" },
};

/** The kind for a bucket and prefix the route was sent, or null if they don't go together. */
export function uploadKindFor(bucket: string, prefix: string): UploadKind | null {
  for (const [kind, t] of Object.entries(UPLOAD_TARGETS) as [UploadKind, (typeof UPLOAD_TARGETS)[UploadKind]][]) {
    if (t.bucket === bucket && t.prefix === prefix) return kind;
  }
  return null;
}

/** Why an upload was refused (the route's `code`). */
export type UploadErrorCode =
  | "too_large"
  | "wrong_type"
  | "rejected"
  | "unchecked"
  | "storage"
  | "bad_request"
  | "network";

const NOUN: Record<UploadKind, string> = {
  avatar: "photo",
  cover: "banner",
  photo: "photo",
  "message-image": "photo",
  voice: "voice note",
  "story-cover": "cover",
};

function kindNoun(kind: UploadKind): string {
  return NOUN[kind];
}

/** The person-facing line for each refusal. `reasons` come from the image check. */
export function uploadErrorText(code: UploadErrorCode, kind: UploadKind, reasons: readonly string[] = []): string {
  const noun = kindNoun(kind);
  const audio = UPLOAD_TARGETS[kind].media === "audio";
  switch (code) {
    case "too_large":
      return audio
        ? `That voice note is too big (over ${MAX_UPLOAD_LABEL}). Try a shorter one.`
        : `That image is too big. Pick one under ${MAX_UPLOAD_LABEL}.`;
    case "wrong_type":
      return audio
        ? "That recording's format isn't supported. Try recording again."
        : "That file type can't be used. Pick a JPEG, PNG, GIF or WebP image.";
    case "rejected": {
      const why = reasons.filter(Boolean).join(", ");
      return why ? `This image can't be used as your ${noun}: ${why.toLowerCase()}.` : `This image can't be used as your ${noun}. Please pick another.`;
    }
    case "unchecked":
      return "We couldn't check this image right now. Please try again in a moment.";
    case "storage":
      return `We couldn't save your ${noun}. Please try again in a moment.`;
    case "network":
      return "Couldn't reach Ostracon. Check your connection and try again.";
    case "bad_request":
    default:
      return `That ${noun} couldn't be uploaded. Please try again.`;
  }
}

/** Refuse early, before sending: too big or the wrong type. null when it looks fine. */
export function uploadProblem(
  file: { size?: number | null; type?: string | null },
  kind: UploadKind,
): { code: UploadErrorCode; message: string } | null {
  if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) {
    return { code: "too_large", message: uploadErrorText("too_large", kind) };
  }
  const type = (file.type ?? "").toLowerCase();
  if (type) {
    const allowed: readonly string[] = UPLOAD_TARGETS[kind].media === "audio" ? AUDIO_UPLOAD_TYPES : IMAGE_UPLOAD_TYPES;
    if (!allowed.includes(type)) return { code: "wrong_type", message: uploadErrorText("wrong_type", kind) };
  }
  return null;
}

const CODES: readonly UploadErrorCode[] = ["too_large", "wrong_type", "rejected", "unchecked", "storage", "bad_request", "network"];

/**
 * The message for a failed upload response: the route's `code` (with the
 * image check's `reasons`) when there is one, else by HTTP status.
 */
export function uploadFailureMessage(
  status: number,
  body: { code?: unknown; error?: unknown; reasons?: unknown } | null | undefined,
  kind: UploadKind,
): string {
  const code = typeof body?.code === "string" && (CODES as readonly string[]).includes(body.code) ? (body.code as UploadErrorCode) : null;
  const reasons = Array.isArray(body?.reasons) ? body!.reasons.filter((r): r is string => typeof r === "string") : [];
  if (code) return uploadErrorText(code, kind, reasons);
  if (status === 413) return uploadErrorText("too_large", kind);
  if (status === 415) return uploadErrorText("wrong_type", kind);
  if (status === 422) return uploadErrorText("rejected", kind, reasons);
  if (status === 503) return uploadErrorText("unchecked", kind);
  if (status === 0) return uploadErrorText("network", kind);
  if (typeof body?.error === "string" && body.error && status < 500) return body.error;
  return uploadErrorText("storage", kind);
}

/**
 * What the bytes are, from their first few (magic numbers), whatever the
 * file name or the declared type say. HEIC is recognised so the person is
 * told it can't be used. null: not an image we know.
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) {
    return "image/gif";
  }
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp") {
    const brand = ascii(b, 8, 4);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) return "image/heic";
    if (brand === "avif" || brand === "avis") return "image/avif";
  }
  return null;
}

function ascii(b: Uint8Array, start: number, length: number): string {
  let s = "";
  for (let i = start; i < start + length && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

/** A file name extension for a type we take (`jpg`, `png`, `m4a`…). */
export function uploadExtension(type: string): string {
  switch (type) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/gif":
      return "gif";
    case "image/webp":
      return "webp";
    case "audio/mpeg":
      return "mp3";
    case "audio/webm":
      return "webm";
    case "audio/mp4":
    case "audio/x-m4a":
      return "m4a";
    case "audio/aac":
      return "aac";
    default:
      return "bin";
  }
}

// ---------------------------------------------------------------------------
// Alt text (F.23): images people upload into a message or as a story cover
// can carry a description, read by screen readers and shown behind "ALT".
// ---------------------------------------------------------------------------

export const MAX_ALT_TEXT_LENGTH = 1000;

/**
 * Alt text as stored: trimmed, whitespace collapsed, empty is null. Error
 * if it isn't text or is too long.
 */
export function normaliseAltText(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Alt text must be text" };
  const value = raw.replace(/\s+/g, " ").trim();
  if ([...value].length > MAX_ALT_TEXT_LENGTH) {
    return { ok: false, error: `Alt text must be ${MAX_ALT_TEXT_LENGTH} characters or less` };
  }
  return { ok: true, value: value || null };
}

/** The badge on an image that has alt text. */
export const ALT_BADGE = "ALT";
