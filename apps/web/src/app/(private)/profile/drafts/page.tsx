import Link from "next/link";
import { redirect } from "next/navigation";
import { IconArrowLeft, IconNotes } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { listDrafts, listScheduled } from "@/lib/server/profile-tabs";
import DraftsFeed from "@/components/profile/drafts-feed";
import ScheduledList from "@/components/profile/scheduled-list";
import QuietRefresh from "@/components/system/quiet-refresh";
import { DRAFTS_NOTE } from "@ostracon/shared/profile-copy";

export const metadata = {
  title: "Drafts | Ostracon",
};

/**
 * Your drafts (F.39: no longer a profile tab): what's scheduled, then posts
 * and chapters saved from Write, the same on the web and in the app. Opened
 * from the drawer (under Saved) and Write's header.
 */
export default async function DraftsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const client = supabase as unknown as SupabaseClient;
  const [drafts, scheduled] = await Promise.all([
    listDrafts(client, user.id, { limit: 20 }).catch((error) => {
      console.error("[drafts] list:", error);
      return { drafts: [], nextCursor: null };
    }),
    listScheduled(client, user.id, { limit: 20 }).catch((error) => {
      console.error("[drafts] scheduled:", error);
      return null;
    }),
  ]);

  return (
    <div className="mx-auto w-full max-w-column pb-[70px]">
      <QuietRefresh token={crypto.randomUUID()} />
      <div className="mb-4">
        <Link
          href="/profile"
          className="mb-1 inline-flex min-h-tap items-center gap-1 text-ui-xs text-pencil transition-colors duration-160 ease-out hover:text-ink"
        >
          <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" /> Your profile
        </Link>
        <div className="flex items-start gap-3">
          <div className="rounded-card bg-coral-tint p-3 text-ink">
            <IconNotes size={28} stroke={1.5} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold leading-tight text-ink md:text-3xl">Drafts</h1>
            <p className="mt-1 text-ui-xs text-pencil">{DRAFTS_NOTE}</p>
          </div>
        </div>
      </div>
      {/* Keyed by what they hold, so a post moving between the two shows
          once the page has been read again. */}
      {scheduled && (
        <ScheduledList key={scheduled.scheduled.map((s) => `${s.id}:${s.revision}`).join()} initial={scheduled} />
      )}
      <DraftsFeed key={`${drafts.drafts[0]?.id}:${drafts.drafts[0]?.updatedAt}`} initial={drafts} />
    </div>
  );
}
