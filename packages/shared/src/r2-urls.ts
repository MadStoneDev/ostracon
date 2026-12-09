/**
 * Public URLs of R2 objects, built and read back in one place.
 *
 * R2 serves each bucket from its own public address: a managed
 * `pub-….r2.dev` URL or a custom domain, with the object key straight
 * after it (`<bucketBase>/<key>`). A single shared base that names the
 * bucket in the path (`<base>/<bucket>/<key>`) only works behind a proxy
 * that routes by bucket, so it's kept as a fallback for that setup.
 *
 * F.19: the deployment set NEXT_PUBLIC_R2_PUBLIC_URL to the avatars
 * bucket's r2.dev address while every URL was built as
 * `<base>/<bucket>/<key>`, so no stored image could ever load.
 *
 * Pure, for both apps and `node --test`.
 */

export const R2_BUCKETS = ["ostracon-avatars", "ostracon-images"] as const;
export type R2BucketName = (typeof R2_BUCKETS)[number];

/**
 * Where uploads are served. A string is the shared base
 * (`<base>/<bucket>/<key>`); `buckets` gives each bucket its own base
 * (`<bucketBase>/<key>`), which wins over `shared` for that bucket.
 */
export type R2PublicBases =
  | string
  | { shared?: string | null; buckets?: Partial<Record<R2BucketName, string | null | undefined>> };

function trimBase(base: string | null | undefined): string {
  return (base ?? "").trim().replace(/\/+$/, "");
}

function normalise(bases: R2PublicBases): { shared: string; buckets: Partial<Record<R2BucketName, string>> } {
  if (typeof bases === "string") return { shared: trimBase(bases), buckets: {} };
  const buckets: Partial<Record<R2BucketName, string>> = {};
  for (const b of R2_BUCKETS) {
    const v = trimBase(bases.buckets?.[b]);
    if (v) buckets[b] = v;
  }
  return { shared: trimBase(bases.shared), buckets };
}

export function isR2Bucket(value: unknown): value is R2BucketName {
  return typeof value === "string" && (R2_BUCKETS as readonly string[]).includes(value);
}

/** True when uploads to `bucket` would get a public URL. */
export function hasR2PublicBase(bases: R2PublicBases, bucket: R2BucketName): boolean {
  const n = normalise(bases);
  return Boolean(n.buckets[bucket] || n.shared);
}

/** The public URL of `key` in `bucket`, or null when no base is configured for it. */
export function r2PublicUrl(bases: R2PublicBases, bucket: R2BucketName, key: string): string | null {
  const n = normalise(bases);
  const path = key.split("/").map(encodeURIComponent).join("/");
  if (n.buckets[bucket]) return `${n.buckets[bucket]}/${path}`;
  if (n.shared) return `${n.shared}/${bucket}/${path}`;
  return null;
}

/** A key we'd have written: no empty, `.` or `..` segments, no backslashes. */
function safeKey(raw: string): string | null {
  let key: string;
  try {
    key = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!key || key.startsWith("/") || key.includes("\\")) return null;
  if (key.split("/").some((part) => part === "" || part === "." || part === "..")) return null;
  return key;
}

/** `url` under `base` (same origin, path below it): the rest of the path, else null. */
function under(url: URL, base: string): string | null {
  let b: URL;
  try {
    b = new URL(base);
  } catch {
    return null;
  }
  if (url.origin !== b.origin) return null;
  const basePath = b.pathname.replace(/\/+$/, "");
  if (!url.pathname.startsWith(`${basePath}/`)) return null;
  return url.pathname.slice(basePath.length + 1);
}

/**
 * Split one of our public URLs into bucket and key; null for anything else
 * (another host, an unknown bucket, a query, odd keys), so an arbitrary URL
 * can never name an object. A query string or fragment is ignored only when
 * `allowQuery` is set (admin deletes of older links); uploads never have one.
 */
export function parseR2PublicUrl(
  url: string,
  bases: R2PublicBases,
  options: { allowQuery?: boolean } = { allowQuery: true },
): { bucket: R2BucketName; key: string } | null {
  if (typeof url !== "string" || !url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  if (!options.allowQuery && (parsed.search || parsed.hash)) return null;

  const n = normalise(bases);
  for (const bucket of R2_BUCKETS) {
    const base = n.buckets[bucket];
    if (!base) continue;
    const rest = under(parsed, base);
    if (rest === null) continue;
    const key = safeKey(rest);
    return key ? { bucket, key } : null;
  }
  if (n.shared) {
    const rest = under(parsed, n.shared);
    if (rest === null) return null;
    const slash = rest.indexOf("/");
    if (slash <= 0) return null;
    const bucket = rest.slice(0, slash);
    if (!isR2Bucket(bucket)) return null;
    const key = safeKey(rest.slice(slash + 1));
    return key ? { bucket, key } : null;
  }
  return null;
}
