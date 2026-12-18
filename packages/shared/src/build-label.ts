/**
 * What's running, for the foot of the drawer and of Settings on the web and
 * in the app: "Ostracon 0.6.0 · 7738329". Without a commit hash (a build
 * from a copy without git) it's the version alone. Pure.
 */
export function buildLabel(version: string, commit: unknown): string {
  const hash = typeof commit === "string" ? commit.trim() : "";
  return /^[0-9a-f]{7,40}$/i.test(hash) ? `Ostracon ${version} · ${hash.slice(0, 7)}` : `Ostracon ${version}`;
}
