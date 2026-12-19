import Link from "next/link";
import { requireAdminContext } from "@/utils/admin";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  SUBSCRIBER_STATE_LABELS,
  currentSubscription,
  isStaffGrant,
  subscriberState,
  type SubscriberState,
} from "@/lib/admin/subscriber-state";
import { IconChevronRight, IconSparkles } from "@tabler/icons-react";
import { AdminCard, AdminEmpty, AdminHeader, Pill, type Tone } from "@/components/admin/admin-ui";
import { FilterChips } from "@/components/ui/filter-chips";

/**
 * Ostracon+ subscribers, read from subscriptions (kept in step by the Stripe
 * webhook) and what staff have given (G.1). No Stripe calls. Each person's
 * current subscription, or their latest, decides their list.
 */
export const dynamic = "force-dynamic";

const TABS: { value: SubscriberState | "cancelled_all"; label: string; states: SubscriberState[] }[] = [
  { value: "active", label: "Active", states: ["active", "cancelling"] },
  { value: "cancelled_all", label: "Cancelled", states: ["cancelling", "cancelled"] },
  { value: "failed_payment", label: "Failed payment", states: ["failed_payment"] },
];

/** Pill tone per state: failed payments need a look, cancelling is coming up. */
const STATE_TONE: Record<SubscriberState, Tone> = {
  active: "good",
  cancelling: "due",
  cancelled: "neutral",
  failed_payment: "urgent",
  other: "neutral",
};

function when(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

type Row = {
  profile_id: string;
  status: string | null;
  cancel_at: string | null;
  cancelled_at: string | null;
  current_period_end: string | null;
  created_at: string | null;
  updated_at: string | null;
  stripe_subscription_id: string | null;
  stripe_checkout_id: string | null;
  subscription_packages: { display_name: string } | { display_name: string }[] | null;
};

export default async function AdminSubscribers({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  await requireAdminContext();
  const { s = "active" } = await searchParams;
  const tab = TABS.find((t) => t.value === s) ?? TABS[0];

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("subscriptions")
    .select(
      "profile_id, status, cancel_at, cancelled_at, current_period_end, created_at, updated_at, stripe_subscription_id, stripe_checkout_id, subscription_packages(display_name)",
    )
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) console.error("[admin] subscriptions:", error);

  // One per person.
  const byPerson = new Map<string, Row[]>();
  for (const row of (data ?? []) as Row[]) {
    byPerson.set(row.profile_id, [...(byPerson.get(row.profile_id) ?? []), row]);
  }
  const rows = [...byPerson.values()].map((own) => {
    const r = currentSubscription(own)!;
    return { ...r, state: subscriberState(r), granted: isStaffGrant(r) };
  });

  const counts = {
    active: rows.filter((r) => r.state === "active" || r.state === "cancelling").length,
    cancelled_all: rows.filter((r) => r.state === "cancelling" || r.state === "cancelled").length,
    failed_payment: rows.filter((r) => r.state === "failed_payment").length,
  } as Record<string, number>;

  const shown = rows.filter((r) => tab.states.includes(r.state));
  const ids = shown.map((r) => r.profile_id);
  const { data: profiles } = ids.length
    ? await admin.from("profiles").select("id, username").in("id", ids)
    : { data: [] as { id: string; username: string }[] };
  const names = new Map((profiles ?? []).map((p) => [p.id as string, p.username as string]));

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <AdminHeader
        title="Ostracon+"
        description="Subscribers, and people staff have given Ostracon+. Cancelled includes people whose plan ends at the end of the period."
      />

      <FilterChips
        ariaLabel="Subscriber lists"
        value={tab.value}
        items={TABS.map((t) => ({
          value: t.value,
          label: `${t.label} (${counts[t.value] ?? 0})`,
          href: `/admin/subscribers?s=${t.value}`,
        }))}
      />

      {shown.length === 0 ? (
        <AdminEmpty icon={<IconSparkles stroke={1.5} />} title="Nobody here." />
      ) : (
        <AdminCard as="ul">
          {shown.map((r) => {
            const pkg = Array.isArray(r.subscription_packages)
              ? r.subscription_packages[0]
              : r.subscription_packages;
            return (
              <li key={r.profile_id}>
                <Link
                  href={`/admin/users/${r.profile_id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-160 ease-out hover:bg-paper/70 focus-visible:-outline-offset-2"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="truncate text-ui-lg font-medium text-ink">
                      @{names.get(r.profile_id) ?? r.profile_id.slice(0, 8)}
                    </div>
                    <div className="text-ui-sm text-pencil">
                      {r.granted ? "Given by staff" : (pkg?.display_name ?? "Ostracon+")} · since {when(r.created_at)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                    <Pill tone={STATE_TONE[r.state]}>{SUBSCRIBER_STATE_LABELS[r.state]}</Pill>
                    <div className="text-ui-xs tabular-nums text-pencil">
                      {r.state === "cancelled"
                        ? `ended ${when(r.cancelled_at ?? r.current_period_end)}`
                        : r.state === "cancelling"
                          ? `ends ${when(r.cancel_at ?? r.current_period_end)}`
                          : r.state === "failed_payment"
                            ? `since ${when(r.updated_at)}`
                            : !r.granted
                              ? `renews ${when(r.current_period_end)}`
                              : r.current_period_end
                                ? `until ${when(r.current_period_end)}`
                                : "no end"}
                    </div>
                  </div>
                  <IconChevronRight size={18} stroke={1.5} className="shrink-0 text-pencil" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </AdminCard>
      )}
    </div>
  );
}
