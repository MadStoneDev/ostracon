// Module resolution for the route tests (src/test/register.mjs): "@/" paths
// and extensionless .ts imports as Next resolves them, and a few modules
// swapped for in-memory fakes (src/test/fakes). Test-only.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = new URL("../", import.meta.url);
const FAKES = new URL("./fakes/", import.meta.url);

const FAKED = {
  "@supabase/supabase-js": "supabase-js.mjs",
  "@/utils/supabase/server": "supabase-server.mjs",
  "@/utils/redis/client": "redis.mjs",
  "@/lib/resend": "resend.mjs",
  "@/lib/r2": "r2.mjs",
  "@/utils/sightengine": "sightengine.mjs",
  "@/lib/push/events": "push-events.mjs",
  "@/lib/server/accounts": "accounts.mjs",
  "next/server": "next-server.mjs",
  "next/headers": "next-headers.mjs",
  "next/cache": "next-cache.mjs",
  "next/navigation": "next-navigation.mjs",
};

function firstExisting(base) {
  for (const ext of ["", ".ts", ".tsx", ".mjs", "/index.ts"]) {
    const path = fileURLToPath(base) + ext;
    if (existsSync(path) && !path.endsWith("/") && (ext !== "" || /\.[cm]?[jt]sx?$/.test(path))) {
      return pathToFileURL(path).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  const fake = FAKED[specifier];
  // The fakes themselves load the real "next/server.js".
  if (fake) return { url: new URL(fake, FAKES).href, shortCircuit: true };

  if (specifier.startsWith("@/")) {
    const url = firstExisting(new URL(specifier.slice(2), SRC));
    if (url) return { url, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const target = new URL(specifier, context.parentURL);
    if (!/\.[cm]?[jt]sx?$/.test(target.pathname)) {
      const url = firstExisting(target);
      if (url) return { url, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
