import type { MetadataRoute } from "next";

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
        disallow: [
          "/api/",
          "/auth/",
          "/settings",
          "/messages",
          "/profile/setup",
          "/profile/drafts",
          "/post/new",
          "/post/*/edit",
        ],
      },
    ],
  };
}
