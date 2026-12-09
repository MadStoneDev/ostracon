/**
 * Profile setup and edits: what the forms send to POST /api/profile/setup
 * and PATCH /api/profile (api.md › Profiles). The server checks everything
 * again (reserved names, uniqueness, moderation); this only catches the
 * obvious early. Pure, for `node --test`.
 */

export const MAX_DISPLAY_NAME = 40;
export const MAX_BIO = 500;

/** Display names: one line, trimmed, 1–40 characters; "" means none. */
export function cleanDisplayName(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

export function displayNameError(value: string): string | null {
  const v = cleanDisplayName(value);
  if (v.length > MAX_DISPLAY_NAME) return `Display names are at most ${MAX_DISPLAY_NAME} characters.`;
  return null;
}

export type ProfilePatch = { displayName?: string | null; bio?: string | null };

/** Only the fields that changed; an emptied field is sent as null (clears it). */
export function profilePatch(
  before: { displayName: string; bio: string },
  after: { displayName: string; bio: string },
): { patch: ProfilePatch } | { error: string } {
  const nameError = displayNameError(after.displayName);
  if (nameError) return { error: nameError };
  const bio = after.bio.trim();
  if (bio.length > MAX_BIO) return { error: `Bios are at most ${MAX_BIO} characters.` };
  const patch: ProfilePatch = {};
  const name = cleanDisplayName(after.displayName);
  if (name !== cleanDisplayName(before.displayName)) patch.displayName = name || null;
  if (bio !== before.bio.trim()) patch.bio = bio || null;
  return { patch };
}

export type SetupBody = {
  username: string;
  displayName?: string;
  dateOfBirth: string;
  bio?: string;
  acceptedTerms: true;
};

/** The body for POST /api/profile/setup (optional fields left out when empty). */
export function setupBody(input: { username: string; displayName: string; dateOfBirth: string; bio: string }): SetupBody {
  const body: SetupBody = { username: input.username.trim(), dateOfBirth: input.dateOfBirth, acceptedTerms: true };
  const name = cleanDisplayName(input.displayName);
  if (name) body.displayName = name;
  const bio = input.bio.trim();
  if (bio) body.bio = bio;
  return body;
}

export type SetupErrorField = "username" | "displayName" | "dob" | "form";

/**
 * Where a refused setup's message belongs: `reserved` and `taken` are the
 * username's; under 21 goes to the age page (the caller refreshes the gate).
 */
export function setupErrorField(status: number, body: { code?: unknown; error?: unknown; underAge?: unknown }): SetupErrorField | "age" {
  const code = typeof body.code === "string" ? body.code : null;
  const message = typeof body.error === "string" ? body.error.toLowerCase() : "";
  if (code === "age_restricted" || body.underAge === true) return "age";
  if (code === "reserved" || code === "taken") return "username";
  if (status === 400 && message.includes("username")) return "username";
  if (status === 400 && message.includes("display name")) return "displayName";
  if (status === 400 && (message.includes("date") || message.includes("birth"))) return "dob";
  return "form";
}
