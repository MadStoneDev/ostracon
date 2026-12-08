import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IconPhone, IconWorld } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/server";
import { calculateAge } from "@/utils/validation";
import { MIN_AGE } from "@/utils/age";
import SignOutButton from "@/components/auth/sign-out-button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { YOUNG_PEOPLE_HELP_LINES } from "@/lib/system-pages";

export const metadata: Metadata = { title: "Ostracon is for adults | Ostracon" };

/**
 * Under 21 (System): Ostracon is for adults, with help lines for young
 * people (Kids Helpline 1800 55 1800 first) and sign out.
 */
export default async function AgeRestrictedPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth");

  const { data: privateProfile } = await supabase
    .from("profile_private")
    .select("date_of_birth")
    .eq("user_id", user.id)
    .maybeSingle();

  if (privateProfile?.date_of_birth && calculateAge(new Date(privateProfile.date_of_birth)) >= MIN_AGE) {
    redirect("/profile/setup");
  }

  return (
    <SystemPage width="medium">
      <div className="flex flex-col gap-6">
        <SystemHeading title={`Ostracon is for people ${MIN_AGE} and over`}>
          <p>
            We can&apos;t let you in yet, and that&apos;s not a judgement on you or what you&apos;re going through. If
            you need someone to talk to right now, these people are there for you, any time, for free.
          </p>
        </SystemHeading>

        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-card-lg border border-rule bg-sheet shadow-raised">
          {YOUNG_PEOPLE_HELP_LINES.map((line) => (
            <li key={line.name} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col">
                <span className="text-ui-lg font-semibold">{line.name}</span>
                <span className="text-ui text-pencil">{line.detail}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`tel:${line.tel}`}
                  className="press inline-flex h-11 items-center gap-2 rounded-pill bg-ink px-4 text-ui-lg font-medium text-paper hover:bg-ink/90"
                >
                  <IconPhone size={18} aria-hidden="true" />
                  {line.phone}
                </a>
                {line.web && (
                  <a
                    href={line.web}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="press inline-flex h-11 items-center gap-2 rounded-pill border border-rule-strong px-4 text-ui-lg text-ink hover:bg-sand"
                    aria-label={`${line.name} website (opens in a new tab)`}
                  >
                    <IconWorld size={18} aria-hidden="true" />
                    Website
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-3">
          <SignOutButton size="lg" variant="secondary" />
          <p className="text-ui-sm text-pencil">
            Entered your date of birth wrong? Contact support from the help page and we&apos;ll sort it out.
          </p>
        </div>
      </div>
    </SystemPage>
  );
}
