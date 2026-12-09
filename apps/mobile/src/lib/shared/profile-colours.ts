// Copied from the web app (apps/web/src/lib/profile-colours.ts). Keep in step with it.
/**
 * Ostracon+ profile colour schemes (docs/design/DESIGN.md "Ostracon+").
 * Import-free for `node --test`. The supporter badge and profile accents use
 * `main`; `light` is the softer companion (banners, tints).
 */

export type ProfileColourId = "coral" | "sea_glass" | "dusk" | "moss" | "ink";

export type ProfileColourScheme = {
  id: ProfileColourId;
  name: string;
  main: string;
  light: string;
};

export const PROFILE_COLOURS: Record<ProfileColourId, ProfileColourScheme> = {
  coral: { id: "coral", name: "Coral", main: "#F29A8D", light: "#F7C9B8" },
  sea_glass: { id: "sea_glass", name: "Sea glass", main: "#8FB8B0", light: "#C9DDD6" },
  dusk: { id: "dusk", name: "Dusk", main: "#8E86B5", light: "#C8C2E0" },
  moss: { id: "moss", name: "Moss", main: "#9AAE7E", light: "#CCD8B8" },
  ink: { id: "ink", name: "Ink", main: "#3A3632", light: "#6E665E" },
};

export const PROFILE_COLOUR_IDS = Object.keys(PROFILE_COLOURS) as ProfileColourId[];

export const DEFAULT_PROFILE_COLOUR: ProfileColourId = "coral";

export function isProfileColourId(value: unknown): value is ProfileColourId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PROFILE_COLOURS, value);
}

/** The scheme for a stored value; anything unknown (or none) is coral. */
export function profileColour(value: string | null | undefined): ProfileColourScheme {
  return PROFILE_COLOURS[isProfileColourId(value) ? value : DEFAULT_PROFILE_COLOUR];
}
