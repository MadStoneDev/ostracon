import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { keptAccounts, multiAccountEnabled } from "@/lib/server/accounts";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { isAddMode } from "@/lib/accounts/switching";
import { signInErrorMessage } from "@/lib/sign-in";
import { SystemHeading, SystemPage } from "@/components/system/system-page";
import SignInForm from "@/components/auth/sign-in-form";
import { ContinueAsList } from "@/components/auth/continue-as-list";
import { Avatar } from "@/components/ui/avatar";

export const metadata: Metadata = {
  title: "Sign in | Ostracon",
  description: "Sign in to Ostracon, or join with your email.",
};

/**
 * Sign in (SignIn.dc.html): "Welcome in." with email and Turnstile, then the
 * 6-digit code from the email (the same email has a sign-in link). With
 * ?add=1 it's "Add an account.": the current one stays signed in, shown above
 * the heading. Accounts still signed in on this browser are offered under the
 * heading ("Continue as"). The age and Terms line sits at the foot.
 */
export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ add?: string | string[]; error?: string | string[] }>;
}) {
  const { add, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const adding = !!user && isAddMode(add) && multiAccountEnabled();

  if (user && !adding) redirect("/explore");

  let current: { username: string; avatarUrl: string | null } | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username, avatar_url")
      .eq("id", user.id)
      .maybeSingle();
    current = { username: profile?.username || "your account", avatarUrl: profile?.avatar_url ?? null };
  }

  const kept = await keptAccounts(user?.id ?? null);
  const full = !!user && kept.length + 1 >= MAX_ACCOUNTS;
  const errorMessage = signInErrorMessage(error);

  const legal = (
    <p className="text-ui-xs leading-normal text-pencil">
      Ostracon is for adults 21 and over. By continuing you agree to the{" "}
      <Link href="/terms-of-service" className="text-coral-ink underline-offset-2 hover:underline">
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy-policy" className="text-coral-ink underline-offset-2 hover:underline">
        Privacy Policy
      </Link>
      .{" "}
      <Link href="/support/contact" className="text-coral-ink underline-offset-2 hover:underline">
        Trouble signing in?
      </Link>
    </p>
  );

  return (
    <SystemPage logo="mark" bottom={legal}>
      <div className="flex flex-col gap-[18px]">
        {adding && current && (
          <div className="flex items-center gap-2.5 rounded-field-lg border border-rule bg-sheet px-3 py-2.5">
            <Avatar src={current.avatarUrl} name={current.username} size="sm" />
            <span className="flex-1 text-ui-sm leading-snug text-pencil">
              Still signed in as <strong className="font-semibold text-ink">@{current.username}</strong>. Add another
              account (up to {MAX_ACCOUNTS}).
            </span>
            <Link href="/explore" className="tap-extend text-ui font-medium text-coral-ink hover:underline">
              Cancel
            </Link>
          </div>
        )}

        {full ? (
          <SystemHeading size="lg" title="Add an account.">
            <p>
              You&apos;re signed in to {MAX_ACCOUNTS} accounts on this browser, the most there can be. Sign out of one
              to add another.
            </p>
            <Link href="/explore" className="mt-4 inline-block text-ui font-medium text-coral-ink hover:underline">
              Back to Ostracon
            </Link>
          </SystemHeading>
        ) : (
          <SignInForm
            adding={adding}
            beforeForm={
              (errorMessage || (!user && kept.length > 0)) && (
                <>
                  {errorMessage && (
                    <p role="alert" className="rounded-field-lg border border-coral/60 bg-coral-tint px-4 py-3 text-ui text-ink">
                      {errorMessage}
                    </p>
                  )}
                  {!user && kept.length > 0 && <ContinueAsList accounts={kept} />}
                </>
              )
            }
          />
        )}
      </div>
    </SystemPage>
  );
}
