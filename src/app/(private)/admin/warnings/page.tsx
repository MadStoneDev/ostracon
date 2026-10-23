import Link from "next/link";
import { IconAlertTriangle, IconClock, IconCheck } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import ResolveAgeWarningActions from "@/components/admin/resolve-age-warning-actions";

interface PageProps {
  searchParams: Promise<{ status?: string }>;
}

const GRACE_DAYS = 7;

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

export default async function AdminWarnings({ searchParams }: PageProps) {
  const { status = "open" } = await searchParams;
  const supabase = await createClient();

  let q = supabase
    .from("age_verification_warnings")
    .select(
      `id, user_id, issued_by, reason, issued_at, resolved_at, resolution,
       user:user_id ( username, avatar_url, account_status ),
       issuer:issued_by ( username )`,
    )
    .order("issued_at", { ascending: false })
    .limit(200);

  if (status === "open") q = q.is("resolved_at", null);
  else if (status === "resolved") q = q.not("resolved_at", "is", null);

  const { data: warnings } = await q;

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Age warnings</h1>
        <p className="text-sm opacity-60">
          Accounts flagged as possibly under 21. Unresolved warnings auto-suspend after {GRACE_DAYS} days.
        </p>
      </header>

      <nav className="flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
        <TabLink active={status === "open"} href="/admin/warnings?status=open" label="Open" />
        <TabLink
          active={status === "resolved"}
          href="/admin/warnings?status=resolved"
          label="Resolved"
        />
        <TabLink active={status === "all"} href="/admin/warnings?status=all" label="All" />
      </nav>

      {!warnings || warnings.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconAlertTriangle size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">
            {status === "open" ? "No open warnings. 🎉" : "Nothing to show."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {warnings.map((w: any) => {
            const age = daysSince(w.issued_at);
            const expiringSoon = !w.resolved_at && age >= GRACE_DAYS - 2;
            const suspended = w.user?.account_status === "suspended";
            return (
              <li
                key={w.id}
                className={`p-4 rounded-xl border transition-colors ${
                  w.resolved_at
                    ? "border-neutral-200 dark:border-neutral-800 opacity-70"
                    : expiringSoon
                      ? "border-rose-500/60 bg-rose-500/5"
                      : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 flex-shrink-0">
                    <IconAlertTriangle size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/profile/${w.user?.username ?? ""}`}
                        className="text-sm font-semibold hover:underline"
                      >
                        @{w.user?.username ?? "deleted-user"}
                      </Link>
                      {suspended && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                          suspended
                        </span>
                      )}
                      {w.resolved_at && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-neutral-200 dark:bg-neutral-800">
                          {w.resolution}
                        </span>
                      )}
                      <span className="text-xs opacity-60 ml-auto flex items-center gap-1">
                        <IconClock size={12} />
                        {age} day{age === 1 ? "" : "s"} ago
                      </span>
                    </div>
                    <p className="mt-1 text-sm">{w.reason}</p>
                    <p className="mt-1 text-xs opacity-50">
                      Issued by @{w.issuer?.username ?? "—"}
                      {expiringSoon && !w.resolved_at && (
                        <span className="ml-2 text-rose-600 dark:text-rose-400 font-semibold">
                          · auto-suspends in {Math.max(0, GRACE_DAYS - age)} day
                          {GRACE_DAYS - age === 1 ? "" : "s"}
                        </span>
                      )}
                    </p>
                    {w.resolved_at ? (
                      <div className="mt-2 flex items-center gap-1 text-xs opacity-60">
                        <IconCheck size={12} />
                        Resolved{" "}
                        {new Date(w.resolved_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </div>
                    ) : (
                      <ResolveAgeWarningActions warningId={w.id} />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TabLink({
  active,
  href,
  label,
}: {
  active: boolean;
  href: string;
  label: string;
}) {
  return (
    <Link
      href={href}
      className={`px-4 py-2 text-sm font-semibold transition-colors border-b-2 -mb-px ${
        active
          ? "border-primary text-primary"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}
