import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import { createClient } from "@/utils/supabase/server";
import { calculateAge } from "@/utils/validation";
import { MIN_AGE } from "@ostracon/shared/age";
import SignOutButton from "@/components/auth/sign-out-button";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import { YOUNG_PEOPLE_HELP_LINES } from "@/lib/system-pages";

export const metadata: Metadata = { title: "Ostracon is for adults | Ostracon" };

/**
 * Under 21 (System.dc.html): Ostracon is for adults, with help lines for
 * young people in a tinted box (Kids Helpline 1800 55 1800 first), Contact
 * support and Sign out.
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
    <SystemPage logo="inline">
      <div className="flex flex-col gap-3.5">
        <SystemHeading title={`Ostracon is for adults ${MIN_AGE} and over.`}>
          <p>
            Based on the date of birth you gave, you can&apos;t use Ostracon yet. If that&apos;s a mistake, contact
            support.
          </p>
        </SystemHeading>

        <section
          aria-labelledby="help-now"
          className="flex flex-col gap-2.5 rounded-field-lg border border-coral/60 bg-coral-tint p-3.5 text-ui leading-normal text-ink"
        >
          <h2 id="help-now" className="font-semibold">
            Need someone to talk to now?
          </h2>
          <ul className="flex flex-col gap-2">
            {YOUNG_PEOPLE_HELP_LINES.map((line) => (
              <li key={line.name} className="flex flex-wrap items-baseline gap-x-2">
                <span>{line.name}</span>
                <a href={`tel:${line.tel}`} className="tap-extend font-semibold underline underline-offset-2">
                  {line.phone}
                </a>
                {line.web && (
                  <a
                    href={line.web}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-extend underline underline-offset-2"
                    aria-label={`${line.name} website (opens in a new tab)`}
                  >
                    Website
                  </a>
                )}
                <span className="w-full text-ui-sm">{line.detail}</span>
              </li>
            ))}
          </ul>
        </section>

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
      </div>
    </SystemPage>
  );
}
