import type { Metadata } from "next";
import Link from "next/link";
import { IconMoodEmpty } from "@tabler/icons-react";

import SignOutButton from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { createClient } from "@/utils/supabase/server";
import { restrictionDetails, type RestrictionDetails } from "@/lib/server/suspension";
import { formatEnd, restrictionReason } from "@/lib/system-pages";

export const metadata: Metadata = { title: "Ostracon" };

/**
 * Where the proxy sends restricted accounts (packages/shared/src/account-access.ts), as
 * in System.dc.html: "Your account is paused." (who, until when, the rule,
 * the moderator's note), banned and deactivated, each with "Appeal this
 * decision" (not for deactivated), Contact support and Sign out. Any other
 * reason is a plain "something went wrong".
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
  let username: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const [found, profile] = await Promise.all([
        reason === "deactivated" ? Promise.resolve(null) : restrictionDetails(user.id, reason),
        supabase.from("profiles").select("username").eq("id", user.id).maybeSingle(),
      ]);
      details = found;
      username = (profile.data?.username as string | null) ?? null;
    }
  } catch (error) {
    console.error("[error page] restriction details:", error);
  }

  const ends = formatEnd(details?.until);
  const who = username ? `@${username}` : "your account";
  const rule = details?.rule ? (
    <>
      {" "}
      for breaking a rule: <strong className="font-semibold text-ink">{details.rule}</strong>
    </>
  ) : null;

  const copy = {
    suspended: {
      title: "Your account is paused.",
      body: (
        <>
          A moderator suspended {who}{" "}
          {ends ? (
            <>
              until <strong className="font-semibold text-ink">{ends}</strong> (Brisbane time)
            </>
          ) : (
            "until a moderator lifts it"
          )}
          {rule}.
        </>
      ),
      more: ends
        ? "While it's paused you can't post, comment or message. It lifts by itself when the time is up."
        : "While it's paused you can't post, comment or message.",
    },
    banned: {
      title: "Your account has been banned.",
      body: (
        <>
          A moderator banned {who}
          {rule}.
        </>
      ),
      more: "You can no longer use Ostracon. If you think we got this wrong, you can appeal.",
    },
    deactivated: {
      title: "Your account is deactivated.",
      body: <>Contact support if you&apos;d like it back.</>,
      more: null,
    },
  }[reason];

  return (
    <SystemPage logo="inline">
      <div className="flex flex-col gap-3.5">
        <SystemHeading title={copy.title}>
          <p>{copy.body}</p>
        </SystemHeading>

        {details?.note && (
          <div className="rounded-field-lg border border-rule bg-sheet px-3.5 py-3 text-ui leading-normal text-ink">
            Moderator&apos;s note: <span className="whitespace-pre-line">&ldquo;{details.note}&rdquo;</span>
          </div>
        )}

        {copy.more && <p className="text-ui text-pencil">{copy.more}</p>}

        {reason !== "deactivated" && (
          <Button asChild size="lg" block className="h-[50px]">
            <Link href="/appeal">Appeal this decision</Link>
          </Button>
        )}
        <div className="flex items-center justify-between text-ui">
          <Link href="/support" className="tap-extend inline-flex min-h-tap items-center text-coral-ink hover:underline">
            Contact support
          </Link>
          <SignOutButton
            variant="ghost"
            size="sm"
            icon={false}
            className="h-11 px-0 text-ui font-normal text-pencil hover:bg-transparent hover:text-ink"
          />
        </div>

        <p className="text-ui-sm text-pencil">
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
