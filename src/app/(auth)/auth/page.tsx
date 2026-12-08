import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/utils/supabase/server";
import { keptAccounts, multiAccountEnabled } from "@/lib/server/accounts";
import { MAX_ACCOUNTS } from "@/lib/accounts/vault";
import { isAddMode } from "@/lib/accounts/switching";
import { signInErrorMessage } from "@/lib/sign-in";
import { SystemCard, SystemHeading, SystemPage } from "@/components/system/system-page";
import SignInForm from "@/components/auth/sign-in-form";
import { ContinueAsList } from "@/components/auth/continue-as-list";
import { Avatar } from "@/components/ui/avatar";

export const metadata: Metadata = {
  title: "Sign in | Ostracon",
  description: "Sign in to Ostracon, or join with your email.",
};

/**
 * Sign in (SignIn): email and Turnstile, then the 6-digit code from the
 * email (the same email has a sign-in link). With ?add=1 it adds another
 * account and the current one stays signed in. Accounts still signed in on
 * this browser are offered first ("Continue as").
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

  return (
    <SystemPage>
      <div className="flex flex-col gap-6">
        <SystemHeading title={adding ? "Add another account" : "Sign in or join"}>
          {adding && current ? (
            <p>
              You&apos;ll stay signed in as <strong className="font-semibold text-ink">@{current.username}</strong> and can
              switch from your avatar.
            </p>
          ) : (
            <p>Enter your email and we&apos;ll send you a 6-digit code. New here? This creates your account.</p>
          )}
        </SystemHeading>

        {adding && current && (
          <div className="flex items-center gap-3 rounded-card border border-rule bg-sheet px-3 py-2.5">
            <Avatar src={current.avatarUrl} name={current.username} size="sm" />
            <span className="flex-1 text-ui">
              Signed in as <span className="font-semibold">@{current.username}</span>
            </span>
            <Link href="/explore" className="tap-extend text-ui font-medium text-coral-ink hover:underline">
              Cancel
            </Link>
          </div>
        )}

        {!user && kept.length > 0 && <ContinueAsList accounts={kept} />}

        {errorMessage && (
          <p role="alert" className="rounded-card border border-coral/60 bg-coral-tint px-4 py-3 text-ui text-ink">
            {errorMessage}
          </p>
        )}

        {full ? (
          <SystemCard>
            <p className="text-ui-lg">
              You&apos;re signed in to {MAX_ACCOUNTS} accounts on this browser, the most there can be. Sign out of one
              to add another.
            </p>
            <Link href="/explore" className="mt-4 inline-block text-ui font-medium text-coral-ink hover:underline">
              Back to Ostracon
            </Link>
          </SystemCard>
        ) : (
          <SystemCard>
            <SignInForm adding={adding} />
          </SystemCard>
        )}

        <p className="text-ui-sm leading-relaxed text-pencil">
          Ostracon is for adults 21 and over. By continuing you agree to the{" "}
          <Link href="/terms-of-service" className="text-coral-ink underline-offset-2 hover:underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy-policy" className="text-coral-ink underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          . Trouble signing in?{" "}
          <Link href="/support/contact" className="text-coral-ink underline-offset-2 hover:underline">
            Contact support
          </Link>
          .
        </p>
      </div>
    </SystemPage>
  );
}
