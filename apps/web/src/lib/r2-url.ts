/**
 * Where uploads are served, from the environment, and the URL rules in
 * packages/shared/src/r2-urls.ts. R2 gives each bucket its own public
 * address (an r2.dev URL or a custom domain): set
 * NEXT_PUBLIC_R2_AVATARS_URL and NEXT_PUBLIC_R2_IMAGES_URL. The older
 * NEXT_PUBLIC_R2_PUBLIC_URL is a shared base that names the bucket in the
 * path (`<base>/<bucket>/<key>`), for a proxy that routes by bucket; it's
 * used for a bucket with no address of its own. Pure, for `node --test`.
 */
import type { R2PublicBases } from "@ostracon/shared/r2-urls";

export { R2_BUCKETS, parseR2PublicUrl, r2PublicUrl, type R2BucketName } from "@ostracon/shared/r2-urls";

type Env = Record<string, string | undefined>;

export function r2PublicBases(env: Env = process.env): R2PublicBases {
  return {
    shared: env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "",
    buckets: {
      "ostracon-avatars": env.NEXT_PUBLIC_R2_AVATARS_URL ?? "",
      "ostracon-images": env.NEXT_PUBLIC_R2_IMAGES_URL ?? "",
    },
  };
}

/** The hosts uploads are served from (for the Content-Security-Policy). */
export function r2PublicHosts(env: Env = process.env): string[] {
  const hosts = new Set<string>();
  for (const raw of [env.NEXT_PUBLIC_R2_PUBLIC_URL, env.NEXT_PUBLIC_R2_AVATARS_URL, env.NEXT_PUBLIC_R2_IMAGES_URL]) {
    if (!raw) continue;
    try {
      hosts.add(new URL(raw).host);
    } catch {
      // Not a URL: nothing to allow.
    }
  }
  return [...hosts];
}
