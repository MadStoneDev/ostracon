import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { readVault } from "@/lib/server/accounts";
import { safeNext } from "@/lib/system-pages";
import { SystemPage } from "@/components/system/system-page";
import { SwitchingPanel } from "@/components/account/switching-panel";

export const metadata: Metadata = {
  title: "Switching account | Ostracon",
  robots: { index: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a tapped push goes when this browser holds several accounts
 * (public/sw.js): switch to the push's account, then open what it was about.
 * Already that account: straight through. The switch itself is a server
 * action, so a link to this page alone can't change accounts.
 */
export default async function SwitchPage({
  searchParams,
}: {
  searchParams: Promise<{ to?: string | string[]; next?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next, "/notifications");
  const to = Array.isArray(params.to) ? params.to[0] : params.to;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!to || !UUID_RE.test(to) || user?.id === to) redirect(next);

  const vault = await readVault();
  if (!vault.accounts.some((a) => a.id === to)) redirect(next);

  return (
    <SystemPage logoHref={null} footer={false}>
      <SwitchingPanel to={to} next={next} />
    </SystemPage>
  );
}
