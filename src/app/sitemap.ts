import type { MetadataRoute } from "next";

import { MARKETING_PATHS } from "@/lib/marketing";

/**
 * Only the marketing pages. Nothing people write is public (every post sits
 * behind an account), so no profile, post, story or community is listed.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080").replace(/\/+$/, "");
  return MARKETING_PATHS.map((path) => ({
    url: `${site}${path}`,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.5,
  }));
}
