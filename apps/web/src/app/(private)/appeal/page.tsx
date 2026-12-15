import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import SignOutButton from "@/components/auth/sign-out-button";
import { listAppealableDecisions } from "@/lib/server/appeals";
import { APPEAL_TEXT, decisionStatusLabel } from "@ostracon/shared/appeals";

/**
 * Decisions the signed-in user can appeal. Suspended and banned users can
 * reach this page (packages/shared/src/account-access.ts); a suspension or ban that
 * didn't come from a report is appealed through support. The app's Appeals
 * screen lists the same (GET /api/appeals, src/lib/server/appeals.ts).
 */
export default async function AppealIndexPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, decisions] = await Promise.all([
    supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle(),
    listAppealableDecisions({ userId: user.id, supabase }),
  ]);

  const status = profile?.account_status ?? "active";
  const restricted = status === "suspended" || status === "banned";

  return (
    <div className="max-w-2xl mx-auto w-full grid gap-6 text-ink">
      <header>
        <h1 className="font-reading text-2xl font-semibold">{APPEAL_TEXT.title}</h1>
        <p className="mt-2 text-ui text-pencil">
          {restricted ? APPEAL_TEXT.restrictedIntro(status) : APPEAL_TEXT.intro}
        </p>
      </header>

      {decisions.length === 0 ? (
        <p className="text-ui text-pencil p-4 rounded-card bg-sand">{APPEAL_TEXT.none}</p>
      ) : (
        <ul className="grid gap-2">
          {decisions.map((d) => (
            <li key={`${d.type}-${d.id}`}>
              <Link
                href={`/appeal/${d.type}/${d.id}`}
                className="press-card block p-4 rounded-card border border-rule bg-sheet transition-colors duration-200 ease-out hover:border-rule-strong"
              >
                <div className="font-semibold text-ui">{d.label}</div>
                <div className="mt-1 text-ui text-pencil">{d.detail}</div>
                <div className="mt-1 text-ui-xs text-pencil">
                  {decisionStatusLabel(d.status)}
                  {d.resolvedAt ? ` · ${new Date(d.resolvedAt).toLocaleDateString()}` : ""}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-3">
        <Link href="/support#contact-form" className={buttonVariants({ variant: "secondary" })}>
          {APPEAL_TEXT.contactSupport}
        </Link>
        <SignOutButton />
      </div>
    </div>
  );
}
