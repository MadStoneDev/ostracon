/**
 * Profile photos (F.25, ProfilePhotos.dc.html option A): up to six per
 * profile, free for everyone, a strip of tall thumbnails under the bio that
 * opens the full-screen viewer. Uploaded through POST /api/me/photos
 * (docs/api.md › Profile photos), checked by Sightengine with the stricter
 * policy below, stored in R2. Pure, for both apps and `node --test`.
 */

export const MAX_PROFILE_PHOTOS = 6;

/**
 * Whether a profile shows its photo strip (F.38): always on your own (it has
 * the dashed Add photo tile), and for anyone else only once there are
 * photos; until then visitors see nothing, not an empty tile.
 */
export function photoStripShown(own: boolean, count: number): boolean {
  return own || count > 0;
}

/** The dashed Add photo tile at the end of the strip: your own profile only, while there's room. */
export function canAddPhoto(own: boolean, count: number): boolean {
  return own && count < MAX_PROFILE_PHOTOS;
}

/** The rules a profile photo is checked against, in the order they're told. */
export const PROFILE_PHOTO_RULES = ["minor", "nudity", "sexual", "gore", "self_harm", "weapon", "hate"] as const;
export type ProfilePhotoRule = (typeof PROFILE_PHOTO_RULES)[number];

/** Each rule as the refusal states it. */
export const PROFILE_PHOTO_RULE_TEXT: Record<ProfilePhotoRule, string> = {
  minor: "no photos with a child in them",
  nudity: "no nudity",
  sexual: "no sexual content",
  gore: "no gore or graphic violence",
  self_harm: "no self-harm",
  weapon: "no weapons aimed at people",
  hate: "no hate symbols",
};

export function isProfilePhotoRule(value: unknown): value is ProfilePhotoRule {
  return typeof value === "string" && (PROFILE_PHOTO_RULES as readonly string[]).includes(value);
}

/** What the add-photo screen says is fine and what isn't. */
export const PROFILE_PHOTO_POLICY = {
  allowed: "Swimwear, bikinis, lingerie and underwear are fine.",
  refused:
    "No nudity, sexual content, gore or graphic violence, self-harm, weapons aimed at people, hate symbols, or photos with a child in them.",
} as const;

/**
 * The refusal for a photo that broke one or more rules, naming them:
 * "This photo can't go on your profile. It breaks our rule: no nudity."
 */
export function profilePhotoRefusal(rules: readonly string[]): string {
  const broken = PROFILE_PHOTO_RULES.filter((r) => rules.includes(r));
  if (broken.length === 0) return "This photo can't go on your profile. Please pick another.";
  const list = broken.map((r) => PROFILE_PHOTO_RULE_TEXT[r]);
  const joined = list.length === 1 ? list[0] : `${list.slice(0, -1).join("; ")}; and ${list[list.length - 1]}`;
  return `This photo can't go on your profile. It breaks ${broken.length === 1 ? "our rule" : "our rules"}: ${joined}.`;
}

/** A photo as the API gives it, in display order. */
export type ProfilePhoto = {
  id: string;
  url: string;
  alt: string | null;
  position: number;
  createdAt: string;
};

export type ProfilePhotosResponse = {
  photos: ProfilePhoto[];
  max: number;
};

/** Refusal codes from POST /api/me/photos besides the upload ones. */
export type ProfilePhotoErrorCode = "limit" | "rejected";

export const PROFILE_PHOTOS_COPY = {
  heading: "Photos",
  add: "Add photo",
  edit: "Edit photos",
  done: "Done",
  addAlt: "Add alt text",
  editAlt: "Edit alt text",
  altLabel: "Alt text",
  altHint: "Describe the photo for people who use screen readers.",
  moveEarlier: "Move earlier",
  moveLater: "Move later",
  delete: "Delete photo",
  deleteConfirm: "Delete this photo?",
  deleteBody: "It comes off your profile straight away.",
  report: "Report photo",
  reported: "Thanks. A moderator will look at it.",
  limit: (max: number) => `You can have up to ${max} photos. Delete one to add another.`,
  count: (n: number, max: number) => `${n} of ${max}`,
  uploading: "Checking your photo…",
  photoOf: (i: number, n: number) => `Photo ${i} of ${n}`,
  empty: "No photos yet.",
} as const;

/** Why someone reports a photo (the admin queue gets the label). */
export const PROFILE_PHOTO_REPORT_REASONS = [
  { value: "minor", label: "A child is in it" },
  { value: "nudity", label: "Nudity or sexual content" },
  { value: "violence", label: "Gore, violence or self-harm" },
  { value: "hate", label: "Hate symbol or hateful" },
  { value: "impersonation", label: "It's someone else (impersonation)" },
  { value: "other", label: "Something else" },
] as const;

export type ProfilePhotoReportReason = (typeof PROFILE_PHOTO_REPORT_REASONS)[number]["value"];

export function isProfilePhotoReportReason(value: unknown): value is ProfilePhotoReportReason {
  return typeof value === "string" && PROFILE_PHOTO_REPORT_REASONS.some((r) => r.value === value);
}

export function profilePhotoReportLabel(value: string): string {
  return PROFILE_PHOTO_REPORT_REASONS.find((r) => r.value === value)?.label ?? value;
}

/** Reports that go to the top of the queue. */
export function profilePhotoReportRisk(reason: string): "critical" | "high" | "medium" {
  if (reason === "minor") return "critical";
  if (reason === "nudity" || reason === "violence" || reason === "hate") return "high";
  return "medium";
}

/** The order after moving one photo a step earlier (-1) or later (+1). Unchanged at the ends. */
export function movePhoto(ids: readonly string[], id: string, step: -1 | 1): string[] {
  const out = [...ids];
  const from = out.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= out.length) return out;
  [out[from], out[to]] = [out[to], out[from]];
  return out;
}

/** A new order must be exactly the photos there are, each once. */
export function isPhotoOrder(order: unknown, current: readonly string[]): order is string[] {
  if (!Array.isArray(order) || order.length !== current.length) return false;
  if (!order.every((id) => typeof id === "string")) return false;
  const set = new Set(order);
  return set.size === current.length && current.every((id) => set.has(id));
}
