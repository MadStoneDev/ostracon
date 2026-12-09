import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import SignOutButton from "@/components/auth/sign-out-button";

/**
 * Decisions the signed-in user can appeal. Suspended and banned users can
 * reach this page (packages/shared/src/account-access.ts); a suspension or ban that
 * didn't come from a report is appealed through support.
 */
export default async function AppealIndexPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: profile }, { data: flagResolutions }, { data: reportResolutions }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("account_status")
        .eq("id", user.id)
        .maybeSingle(),
      // RLS: owners see resolutions about their own posts.
      supabase
        .from("fragment_flag_resolutions")
        .select("id, status, resolution, action_taken, resolved_at, fragments!inner(user_id, title)")
        .eq("fragments.user_id", user.id)
        .in("status", ["resolved", "appealed"])
        .order("resolved_at", { ascending: false })
        .limit(50),
      supabase
        .from("user_report_resolutions")
        .select("id, status, resolution, action_taken, resolved_at")
        .eq("reported_user_id", user.id)
        .in("status", ["resolved", "appealed"])
        .order("resolved_at", { ascending: false })
        .limit(50),
    ]);

  const status = profile?.account_status ?? "active";
  const restricted = status === "suspended" || status === "banned";

  const decisions = [
    ...(reportResolutions ?? []).map((r) => ({
      key: `report-${r.id}`,
      href: `/appeal/report/${r.id}`,
      label: "Decision on your account",
      detail: r.resolution || r.action_taken || "Report resolved",
      status: r.status,
      at: r.resolved_at as string | null,
    })),
    ...(flagResolutions ?? []).map((r) => {
      const fragment = (Array.isArray(r.fragments) ? r.fragments[0] : r.fragments) as
        | { title: string | null }
        | null;
      return {
        key: `flag-${r.id}`,
        href: `/appeal/flag/${r.id}`,
        label: `Decision on your post "${fragment?.title || "Untitled post"}"`,
        detail: r.resolution || r.action_taken || "Flag resolved",
        status: r.status,
        at: r.resolved_at as string | null,
      };
    }),
  ];

  return (
    <div className="max-w-2xl mx-auto w-full grid gap-6 text-ink">
      <header>
        <h1 className="font-reading text-2xl font-semibold">Appeals</h1>
        {restricted ? (
          <p className="mt-2 text-ui text-pencil">
            Your account is {status}. You can appeal a decision below. If your
            account was {status} without a decision listed here, or you want
            to explain anything else, contact support and we&apos;ll review it.
          </p>
        ) : (
          <p className="mt-2 text-ui text-pencil">
            Decisions about your account and posts that you can appeal.
          </p>
        )}
      </header>

      {decisions.length === 0 ? (
        <p className="text-ui text-pencil p-4 rounded-card bg-sand">
          No decisions to appeal.
        </p>
      ) : (
        <ul className="grid gap-2">
          {decisions.map((d) => (
            <li key={d.key}>
              <Link
                href={d.href}
                className="press-card block p-4 rounded-card border border-rule bg-sheet transition-colors duration-200 ease-out hover:border-rule-strong"
              >
                <div className="font-semibold text-ui">{d.label}</div>
                <div className="mt-1 text-ui text-pencil">{d.detail}</div>
                <div className="mt-1 text-ui-xs text-pencil">
                  {d.status === "appealed" ? "Appeal submitted" : "Open to appeal"}
                  {d.at ? ` · ${new Date(d.at).toLocaleDateString()}` : ""}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-3">
        <Link
          href="/support#contact-form"
          className={buttonVariants({ variant: "secondary" })}
        >
          Contact support
        </Link>
        <SignOutButton />
      </div>
    </div>
  );
}
