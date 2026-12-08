import type { MetadataRoute } from "next";

import { robotsAllowList } from "@/lib/marketing";

/**
 * Search engines may index the marketing pages only (src/lib/marketing.ts);
 * everything else is behind an account and disallowed. AI crawlers are
 * refused everywhere.
 */

export default function robots(): MetadataRoute.Robots {
  const aiBots = [
    "GPTBot",
    "ChatGPT-User",
    "OAI-SearchBot",
    "Google-Extended",
    "CCBot",
    "anthropic-ai",
    "ClaudeBot",
    "Claude-Web",
    "PerplexityBot",
    "Perplexity-User",
    "Applebot-Extended",
    "FacebookBot",
    "meta-externalagent",
    "Bytespider",
    "Amazonbot",
    "Omgilibot",
    "ImagesiftBot",
    "cohere-ai",
    "Diffbot",
    "AI2Bot",
  ];

  return {
    rules: [
      ...aiBots.map((userAgent) => ({ userAgent, disallow: "/" })),
      {
        userAgent: "*",
        allow: robotsAllowList(),
        disallow: "/",
      },
    ],
    sitemap: `${(process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3080").replace(/\/+$/, "")}/sitemap.xml`,
  };
}
