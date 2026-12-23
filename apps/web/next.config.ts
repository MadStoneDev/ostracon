import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";

/** The commit being built, for the version label (src/lib/version.ts); empty without git. */
function buildCommit(): string {
  if (process.env.SOURCE_COMMIT) return process.env.SOURCE_COMMIT;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/** Hosts serving uploads (src/lib/r2-url.ts), for img-src and media-src. */
const r2Hosts = [
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
  process.env.NEXT_PUBLIC_R2_AVATARS_URL,
  process.env.NEXT_PUBLIC_R2_IMAGES_URL,
].flatMap((raw) => {
  try {
    return raw ? [new URL(raw).host] : [];
  } catch {
    return [];
  }
});
const r2Sources = [...new Set(r2Hosts)].join(" ");

const nextConfig: NextConfig = {
  env: { BUILD_COMMIT: buildCommit() },
  // Rules and types shared with the app (packages/shared, plain TypeScript).
  transpilePackages: ["@ostracon/shared"],
  experimental: {
    // F.20: pages already seen open at once from the client router cache
    // (Back/Forward, links to them again) for this long; <QuietRefresh />
    // (src/components/system/quiet-refresh.tsx) then fetches them again in
    // the background. Account switches and sign-outs load the page fresh,
    // which empties this cache.
    staleTimes: { dynamic: 300 },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "**.supabase.in",
      },
      {
        protocol: "https",
        hostname: "**.r2.dev",
      },
      {
        protocol: "https",
        hostname: "**.cloudflarestorage.com",
      },
      {
        protocol: "https",
        hostname: "media*.giphy.com",
      },
      {
        protocol: "https",
        hostname: "i.giphy.com",
      },
    ],
  },
  // Let's redirect login and register to /auth
  async redirects() {
    return [
      {
        source: "/login",
        destination: "/auth",
        permanent: false,
      },
      {
        source: "/register",
        destination: "/auth",
        permanent: false,
      },
      {
        source: "/help",
        destination: "/support",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' js.stripe.com challenges.cloudflare.com",
              "style-src 'self' 'unsafe-inline'",
              // Giphy GIFs (media.giphy.com, media0-4.giphy.com, i.giphy.com): the
              // same hosts the server accepts (isGiphyUrl in
              // packages/shared/src/message-rules.ts). A CSP wildcard can only
              // be a whole leftmost label, so "media*.giphy.com" was invalid.
              `img-src 'self' *.supabase.co *.supabase.in *.ostracon.app data: blob: *.stripe.com https://*.giphy.com ${r2Sources}`.trim(),
              `media-src 'self' blob: *.ostracon.app ${r2Sources}`.trim(),
              "font-src 'self'",
              "connect-src 'self' *.supabase.co *.supabase.in *.ostracon.app wss://*.supabase.co wss://*.ostracon.app api.stripe.com api.giphy.com",
              "frame-src 'self' js.stripe.com hooks.stripe.com challenges.cloudflare.com",
              "object-src 'none'",
              "base-uri 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
