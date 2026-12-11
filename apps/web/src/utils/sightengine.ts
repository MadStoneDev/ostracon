/**
 * Server-side Sightengine image moderation.
 * API keys are kept server-side only — never exposed to the client.
 */

import type { ProfilePhotoRule } from "@ostracon/shared/profile-photos";

export type ImageModerationResult = {
  /** Whether the image should be blocked entirely (e.g., full nudity) */
  blocked: boolean;
  /** Whether the image should be flagged for moderator review */
  flagged: boolean;
  /** Whether the content is NSFW (bikini/underwear level) */
  nsfw: boolean;
  /** Risk level for the moderation queue */
  riskLevel: "low" | "medium" | "high" | "critical";
  /** Human-readable reasons */
  reasons: string[];
  /** Raw Sightengine response for audit trail */
  rawData: any;
};

const SIGHTENGINE_MODELS =
  "nudity-2.1,gore-2.0,self-harm,violence,recreational_drug,weapon,medical";

/**
 * Check an image URL against Sightengine moderation.
 *
 * Policy:
 * - Full nudity / sexual content → BLOCKED
 * - Bikini / underwear / suggestive → allowed but flagged NSFW
 * - Violence, gore, self-harm → flagged for review
 * - Everything else → pass
 */
export async function moderateImage(
  imageUrl: string,
): Promise<ImageModerationResult> {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;

  if (!apiUser || !apiSecret) {
    console.warn("Sightengine credentials not configured, skipping moderation");
    return {
      blocked: false,
      flagged: false,
      nsfw: false,
      riskLevel: "low",
      reasons: [],
      rawData: null,
    };
  }

  try {
    const params = new URLSearchParams({
      url: imageUrl,
      models: SIGHTENGINE_MODELS,
      api_user: apiUser,
      api_secret: apiSecret,
    });

    const response = await fetch(
      `https://api.sightengine.com/1.0/check.json?${params.toString()}`,
    );

    if (!response.ok) {
      console.error("Sightengine API error:", response.status);
      return {
        blocked: false,
        flagged: false,
        nsfw: false,
        riskLevel: "low",
        reasons: [],
        rawData: null,
      };
    }

    const data = await response.json();
    return analyseImageResult(data);
  } catch (error) {
    console.error("Error calling Sightengine:", error);
    return {
      blocked: false,
      flagged: false,
      nsfw: false,
      riskLevel: "low",
      reasons: [],
      rawData: null,
    };
  }
}

export type ImageBufferModerationResult = ImageModerationResult & {
  /**
   * True when the image could not be checked (Sightengine unreachable, an API
   * error, or no credentials in production). Callers that must not store
   * unchecked images treat this as a rejection.
   */
  unchecked: boolean;
};

/**
 * Check image bytes with Sightengine before they are stored anywhere.
 * Used for DM images: the file is posted to Sightengine directly, so a
 * rejected image never reaches R2.
 *
 * Unlike moderateImage, a failed check reports `unchecked: true` rather than
 * passing. Without credentials it passes only outside production.
 */
export async function moderateImageBuffer(
  bytes: Uint8Array,
  filename: string,
  contentType: string,
): Promise<ImageBufferModerationResult> {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;
  const pass: ImageBufferModerationResult = {
    blocked: false,
    flagged: false,
    nsfw: false,
    riskLevel: "low",
    reasons: [],
    rawData: null,
    unchecked: false,
  };
  const unchecked: ImageBufferModerationResult = {
    ...pass,
    reasons: ["Image could not be checked"],
    unchecked: true,
  };

  if (!apiUser || !apiSecret) {
    if (process.env.NODE_ENV === "production") {
      console.error("Sightengine credentials not configured; refusing image");
      return unchecked;
    }
    console.warn("Sightengine credentials not configured, skipping moderation");
    return pass;
  }

  try {
    const form = new FormData();
    form.append(
      "media",
      new Blob([bytes as BlobPart], { type: contentType }),
      filename || "image",
    );
    form.append("models", SIGHTENGINE_MODELS);
    form.append("api_user", apiUser);
    form.append("api_secret", apiSecret);

    const response = await fetch("https://api.sightengine.com/1.0/check.json", {
      method: "POST",
      body: form,
    });

    if (!response.ok) {
      console.error("Sightengine API error:", response.status);
      return unchecked;
    }

    const data = await response.json();
    if (data?.status !== "success") {
      console.error("Sightengine check failed:", data?.error?.message ?? data);
      return unchecked;
    }
    return { ...analyseImageResult(data), unchecked: false };
  } catch (error) {
    console.error("Error calling Sightengine:", error);
    return unchecked;
  }
}

function analyseImageResult(result: any): ImageModerationResult {
  const reasons: string[] = [];
  let blocked = false;
  let flagged = false;
  let nsfw = false;
  let riskLevel: "low" | "medium" | "high" | "critical" = "low";

  const bump = (level: "medium" | "high" | "critical") => {
    const order = { low: 0, medium: 1, high: 2, critical: 3 };
    if (order[level] > order[riskLevel]) riskLevel = level;
  };

  // --- Nudity checks ---
  if (result.nudity) {
    const n = result.nudity;

    // BLOCK: explicit nudity / sexual content
    if (n.sexual_activity > 0.7 || n.sexual_display > 0.7) {
      blocked = true;
      reasons.push("Explicit sexual content");
      bump("critical");
    }

    // BLOCK: full nudity (not swimwear)
    if (n.erotica > 0.7) {
      blocked = true;
      reasons.push("Nudity detected");
      bump("critical");
    }

    // FLAG but allow: very suggestive / underwear / bikini
    if (!blocked && (n.very_suggestive > 0.6 || n.suggestive > 0.7)) {
      nsfw = true;
      flagged = true;
      reasons.push("Suggestive content (swimwear/underwear)");
      bump("medium");
    }

    // Mild: just mark NSFW, no flag
    if (!blocked && !flagged && n.mildly_suggestive > 0.7) {
      nsfw = true;
      reasons.push("Mildly suggestive");
    }
  }

  // --- Violence / gore ---
  if (result.gore?.prob > 0.6) {
    flagged = true;
    reasons.push("Gore detected");
    bump("critical");
  }

  if (result.violence > 0.6) {
    flagged = true;
    reasons.push("Violence detected");
    bump("high");
  }

  // --- Self-harm ---
  if (result["self-harm"]?.prob > 0.6) {
    flagged = true;
    reasons.push("Self-harm content");
    bump("critical");
  }

  // --- Weapons ---
  if (result.weapon > 0.6) {
    flagged = true;
    reasons.push("Weapon detected");
    bump("high");
  }

  // --- Drugs ---
  if (result.recreational_drug?.prob > 0.6) {
    nsfw = true;
    flagged = true;
    reasons.push("Drug-related content");
    bump("medium");
  }

  return {
    blocked,
    flagged,
    nsfw,
    riskLevel,
    reasons,
    rawData: result,
  };
}

// ---------------------------------------------------------------------------
// Profile photos (F.25): a stricter policy than other images. Swimwear,
// bikinis, lingerie and underwear are fine; nudity, sexual content, gore or
// graphic violence, self-harm, weapons aimed at people, hate symbols and any
// photo where a face is likely under 18 are refused, naming the rule
// (packages/shared/src/profile-photos.ts).
// ---------------------------------------------------------------------------

const PROFILE_PHOTO_MODELS =
  "nudity-2.1,gore-2.0,self-harm,violence,weapon,offensive-2.0,face-attributes";

/** How sure the check must be before a rule counts as broken. */
export const PROFILE_PHOTO_THRESHOLDS = {
  minor: 0.5,
  nudity: 0.5,
  sexual: 0.5,
  gore: 0.5,
  violence: 0.6,
  selfHarm: 0.5,
  weapon: 0.5,
  hate: 0.5,
} as const;

function num(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && typeof (value as { prob?: unknown }).prob === "number") {
    return (value as { prob: number }).prob;
  }
  return 0;
}

function pick(obj: unknown, ...path: string[]): unknown {
  let cur: unknown = obj;
  for (const key of path) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/** The rules a Sightengine result breaks for a profile photo (empty: fine). */
export function profilePhotoRules(result: unknown): ProfilePhotoRule[] {
  const t = PROFILE_PHOTO_THRESHOLDS;
  const rules = new Set<ProfilePhotoRule>();

  // A child: any face likely under 18.
  const faces = pick(result, "faces");
  if (Array.isArray(faces) && faces.some((f) => num(pick(f, "attributes", "minor")) >= t.minor)) {
    rules.add("minor");
  }

  // Nudity and sexual content; swimwear and underwear (suggestive) pass.
  if (num(pick(result, "nudity", "sexual_display")) >= t.nudity) rules.add("nudity");
  if (num(pick(result, "nudity", "sexual_activity")) >= t.sexual || num(pick(result, "nudity", "erotica")) >= t.sexual) {
    rules.add("sexual");
  }

  // Gore or graphic violence.
  // Violence: the physical-violence class when the model gives classes (a
  // combat sport passes), else its overall score.
  const violence = pick(result, "violence", "classes")
    ? num(pick(result, "violence", "classes", "physical_violence"))
    : num(pick(result, "violence"));
  if (num(pick(result, "gore")) >= t.gore || violence >= t.violence) rules.add("gore");

  if (num(pick(result, "self-harm")) >= t.selfHarm) rules.add("self_harm");

  // Weapons aimed at people (at someone, or at the camera); a weapon held
  // safely or a toy passes.
  if (
    num(pick(result, "weapon", "firearm_action", "aiming_threat")) >= t.weapon ||
    num(pick(result, "weapon", "firearm_action", "aiming_camera")) >= t.weapon ||
    num(pick(result, "violence", "classes", "firearm_threat")) >= t.weapon
  ) {
    rules.add("weapon");
  }

  // Hate symbols (not the Asian swastika, a religious symbol, or a gesture).
  for (const key of ["nazi", "supremacist", "confederate", "terrorist"]) {
    if (num(pick(result, "offensive", key)) >= t.hate) rules.add("hate");
  }

  return [...rules];
}

export type ProfilePhotoCheck = {
  /** The check couldn't run: refuse rather than store an unchecked photo. */
  unchecked: boolean;
  /** Broken rules; empty when the photo is fine. */
  rules: ProfilePhotoRule[];
  riskLevel: "low" | "medium" | "high" | "critical";
  rawData: unknown;
};

/** Check a profile photo's bytes before anything is stored. */
export async function moderateProfilePhoto(
  bytes: Uint8Array,
  filename: string,
  contentType: string,
): Promise<ProfilePhotoCheck> {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;
  const unchecked: ProfilePhotoCheck = { unchecked: true, rules: [], riskLevel: "low", rawData: null };

  if (!apiUser || !apiSecret) {
    if (process.env.NODE_ENV === "production") {
      console.error("Sightengine credentials not configured; refusing profile photo");
      return unchecked;
    }
    console.warn("Sightengine credentials not configured, skipping moderation");
    return { unchecked: false, rules: [], riskLevel: "low", rawData: null };
  }

  try {
    const form = new FormData();
    form.append("media", new Blob([bytes as BlobPart], { type: contentType }), filename || "image");
    form.append("models", PROFILE_PHOTO_MODELS);
    form.append("api_user", apiUser);
    form.append("api_secret", apiSecret);
    const response = await fetch("https://api.sightengine.com/1.0/check.json", { method: "POST", body: form });
    if (!response.ok) {
      console.error("Sightengine API error:", response.status);
      return unchecked;
    }
    const data = await response.json();
    if (data?.status !== "success") {
      console.error("Sightengine check failed:", data?.error?.message ?? data);
      return unchecked;
    }
    const rules = profilePhotoRules(data);
    const riskLevel = rules.some((r) => r === "minor" || r === "nudity" || r === "sexual")
      ? "critical"
      : rules.length
        ? "high"
        : "low";
    return { unchecked: false, rules, riskLevel, rawData: data };
  } catch (error) {
    console.error("Error calling Sightengine:", error);
    return unchecked;
  }
}
