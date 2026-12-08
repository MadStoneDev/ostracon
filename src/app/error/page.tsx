import type { Metadata } from "next";
import Link from "next/link";
import { IconBan, IconClockPause, IconMoodEmpty, IconUserOff } from "@tabler/icons-react";

import SignOutButton from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { SystemCard, SystemFact, SystemHeading, SystemPage } from "@/components/system/system-page";
import { createClient } from "@/utils/supabase/server";
import { restrictionDetails, type RestrictionDetails } from "@/lib/server/suspension";
import { formatEnd, restrictionReason } from "@/lib/system-pages";

export const metadata: Metadata = { title: "Ostracon" };

/**
 * Where the proxy sends restricted accounts (src/lib/account-access.ts):
 * suspended (when it ends, the rule, the moderator's note), banned and
 * deactivated, each with Appeal, Support and Sign out. Any other reason is a
 * plain "something went wrong".
 */
export default async function ErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { reason: raw } = await searchParams;
  const reason = restrictionReason(raw);

  if (!reason) {
    return (
      <SystemPage>
        <div className="flex flex-col gap-6">
          <SystemHeading title="Something went wrong" icon={<IconMoodEmpty />}>
            <p>We couldn&apos;t load that page. It&apos;s not you: please try again in a moment.</p>
          </SystemHeading>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/explore">Go home</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/support">Get help</Link>
            </Button>
          </div>
        </div>
      </SystemPage>
    );
  }

  let details: RestrictionDetails | null = null;
  if (reason !== "deactivated") {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) details = await restrictionDetails(user.id, reason);
    } catch (error) {
      console.error("[error page] restriction details:", error);
    }
  }

  const ends = formatEnd(details?.until);
  const copy = {
    suspended: {
      icon: <IconClockPause />,
      title: "Your account is suspended",
      body: ends
        ? "While it's suspended you can't post, comment or message. It lifts by itself when the time is up."
        : "While it's suspended you can't post, comment or message. A moderator will lift it.",
    },
    banned: {
      icon: <IconBan />,
      title: "Your account has been banned",
      body: "You can no longer use Ostracon. If you think we got this wrong, you can appeal.",
    },
    deactivated: {
      icon: <IconUserOff />,
      title: "Your account is deactivated",
      body: "Contact support if you'd like it back.",
    },
  }[reason];

  return (
    <SystemPage width="medium">
      <div className="flex flex-col gap-6">
        <SystemHeading title={copy.title} icon={copy.icon}>
          <p>{copy.body}</p>
        </SystemHeading>

        {details && (ends || details.rule || details.note) && (
          <SystemCard>
            <dl className="flex flex-col gap-4">
              {reason === "suspended" && (
                <SystemFact label="Ends">{ends ? `${ends} (Brisbane time)` : "When a moderator lifts it"}</SystemFact>
              )}
              {details.rule && <SystemFact label="Rule">{details.rule}</SystemFact>}
              {details.note && (
                <SystemFact label="Note from the moderator">
                  <span className="whitespace-pre-line font-reading text-body-sm">{details.note}</span>
                </SystemFact>
              )}
            </dl>
          </SystemCard>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {reason !== "deactivated" && (
            <Button asChild size="lg">
              <Link href="/appeal">Appeal</Link>
            </Button>
          )}
          <Button asChild size="lg" variant="secondary">
            <Link href="/support">Support</Link>
          </Button>
          <SignOutButton size="lg" variant="ghost" />
        </div>

        <p className="text-ui text-pencil">
          Need to talk to someone now? Lifeline{" "}
          <a href="tel:131114" className="font-medium text-ink underline-offset-2 hover:underline">
            13 11 14
          </a>{" "}
          · Emergency{" "}
          <a href="tel:000" className="font-medium text-ink underline-offset-2 hover:underline">
            000
          </a>
        </p>
      </div>
    </SystemPage>
  );
}
