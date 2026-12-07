/**
 * Split one of our R2 public URLs (`<publicBase>/<bucket>/<key>`, as built by
 * uploadToR2) into bucket and key. Returns null for anything else, so an
 * arbitrary URL can never name an object to delete. Pure, for `node --test`.
 */
export const R2_BUCKETS = ["ostracon-avatars", "ostracon-images"] as const;
export type R2BucketName = (typeof R2_BUCKETS)[number];

export function parseR2PublicUrl(
  url: string,
  publicBase: string,
): { bucket: R2BucketName; key: string } | null {
  if (typeof url !== "string" || !publicBase) return null;
  const base = publicBase.replace(/\/+$/, "");
  if (!url.startsWith(`${base}/`)) return null;

  let rest = url.slice(base.length + 1);
  const cut = rest.search(/[?#]/);
  if (cut !== -1) rest = rest.slice(0, cut);

  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const bucket = rest.slice(0, slash);
  const key = rest.slice(slash + 1);
  if (!(R2_BUCKETS as readonly string[]).includes(bucket)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    return null;
  }
  if (
    !decoded ||
    decoded.startsWith("/") ||
    decoded.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    return null;
  }
  return { bucket: bucket as R2BucketName, key: decoded };
}
