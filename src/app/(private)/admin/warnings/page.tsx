/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import { IconAlertTriangle, IconClock, IconCheck } from "@tabler/icons-react";
import { createClient } from "@/utils/supabase/server";
import { cn } from "@/lib/utils";
import ResolveAgeWarningActions from "@/components/admin/resolve-age-warning-actions";
import { AdminCard, AdminEmpty, AdminHeader, AdminLink, Meta, Pill } from "@/components/admin/admin-ui";
import { FilterChips } from "@/components/ui/filter-chips";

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
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Age warnings"
        description={`Accounts flagged as possibly under 21. Unresolved warnings auto-suspend after ${GRACE_DAYS} days.`}
      />

      <FilterChips
        ariaLabel="Warning status"
        value={status}
        items={[
          { value: "open", label: "Open", href: "/admin/warnings?status=open" },
          { value: "resolved", label: "Resolved", href: "/admin/warnings?status=resolved" },
          { value: "all", label: "All", href: "/admin/warnings?status=all" },
        ]}
      />

      {!warnings || warnings.length === 0 ? (
        <AdminEmpty
          icon={<IconAlertTriangle stroke={1.5} />}
          title={status === "open" ? "No open warnings." : "Nothing to show."}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {warnings.map((w: any) => {
            const age = daysSince(w.issued_at);
            const expiringSoon = !w.resolved_at && age >= GRACE_DAYS - 2;
            const suspended = w.user?.account_status === "suspended";
            return (
              <li key={w.id}>
                <AdminCard
                  padded
                  className={cn(
                    "relative",
                    w.resolved_at
                      ? "border-rule"
                      : expiringSoon
                        ? "border-coral-ink/50 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-coral-ink"
                        : "border-amber-ink/40",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-pill",
                        w.resolved_at ? "bg-sand text-pencil" : "bg-amber-tint text-amber-ink",
                      )}
                      aria-hidden="true"
                    >
                      <IconAlertTriangle size={18} stroke={1.5} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminLink
                          href={`/profile/${w.user?.username ?? ""}`}
                          className="tap-extend text-ui-lg"
                        >
                          @{w.user?.username ?? "deleted-user"}
                        </AdminLink>
                        {suspended && <Pill tone="urgent">Suspended</Pill>}
                        {w.resolved_at && <Pill tone="neutral">{w.resolution}</Pill>}
                        <span className="ml-auto flex items-center gap-1 text-ui-sm tabular-nums text-pencil">
                          <IconClock size={14} stroke={1.5} aria-hidden="true" />
                          {age} day{age === 1 ? "" : "s"} ago
                        </span>
                      </div>
                      <p className="text-ui-lg text-ink">{w.reason}</p>
                      <Meta>
                        <span>Issued by @{w.issuer?.username ?? "—"}</span>
                        {expiringSoon && !w.resolved_at && (
                          <span className="font-semibold text-coral-ink">
                            Auto-suspends in {Math.max(0, GRACE_DAYS - age)} day
                            {GRACE_DAYS - age === 1 ? "" : "s"}
                          </span>
                        )}
                      </Meta>
                    </div>
                  </div>
                  {w.resolved_at ? (
                    <div className="flex items-center gap-1 text-ui-sm text-pencil">
                      <IconCheck size={14} stroke={1.5} aria-hidden="true" />
                      Resolved{" "}
                      {new Date(w.resolved_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </div>
                  ) : (
                    <ResolveAgeWarningActions warningId={w.id} />
                  )}
                </AdminCard>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
