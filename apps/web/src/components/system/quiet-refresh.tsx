"use client";

import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";

/** Render tokens this tab has already shown. */
const seen = new Set<string>();

/**
 * Pages kept in Next's client router cache (next.config.ts staleTimes,
 * F.20) open at once from that copy. This notices when it's showing a
 * copy it has shown before (the server makes a new token for every real
 * render) and fetches the page again in the background: the cached copy
 * stays on screen until the new one is ready, and components that follow
 * their props (the inbox, notifications) update in place.
 */
export default function QuietRefresh({ token }: { token: string }) {
  const router = useRouter();
  useEffect(() => {
    if (seen.has(token)) {
      startTransition(() => router.refresh());
      return;
    }
    seen.add(token);
  }, [token, router]);
  return null;
}
