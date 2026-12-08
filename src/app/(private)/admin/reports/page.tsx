import { IconAlertTriangle, IconFlag3 } from "@tabler/icons-react";
import { requireAdminContext } from "@/utils/admin";
import { loadQueue, type QueueItem } from "@/lib/admin/queue";
import { ageMs, isOverdueForSummary, nowMs, slaLevel } from "@/lib/admin/queue-policy";
import SlaTimer from "@/components/admin/sla-timer";
import { FilterChips } from "@/components/ui/filter-chips";
import {
  AdminCard,
  AdminEmpty,
  AdminHeader,
  AdminRowLink,
  KindLabel,
  Meta,
  Pill,
} from "@/components/admin/admin-ui";

/**
 * One queue for everything: post, comment, DM, user and image reports,
 * keyword flags and repeat blocked-DM senders. Top priority (self-harm,
 * "worried", critical, threats) first, then oldest first. Each item has a
 * timer against the 24-hour target.
 */
export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "top", label: "Top priority" },
  { value: "late", label: "Over 12h" },
] as const;

export default async function AdminQueue({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>;
}) {
  await requireAdminContext();
  const { f = "all" } = await searchParams;
  const items = await loadQueue();
  const now = nowMs();

  const topCount = items.filter((i) => i.top).length;
  const lateCount = items.filter((i) => slaLevel(ageMs(i.createdAt, now)) !== "ok").length;
  const overdueCount = items.filter((i) => isOverdueForSummary(ageMs(i.createdAt, now))).length;

  const shown =
    f === "top"
      ? items.filter((i) => i.top)
      : f === "late"
        ? items.filter((i) => slaLevel(ageMs(i.createdAt, now)) !== "ok")
        : items;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <AdminHeader
        title="Queue"
        description="Everything waiting, top priority first, then oldest. Target: 24 hours."
      >
        <Pill>{items.length} open</Pill>
        {topCount > 0 && (
          <Pill tone="urgent" icon={<IconAlertTriangle stroke={1.5} aria-hidden="true" />}>
            {topCount} top priority
          </Pill>
        )}
        {overdueCount > 0 && <Pill tone="urgent">{overdueCount} over 20h</Pill>}
      </AdminHeader>

      <FilterChips
        ariaLabel="Show"
        value={FILTERS.some((x) => x.value === f) ? f : "all"}
        items={FILTERS.map((filter) => ({
          value: filter.value as string,
          href: filter.value === "all" ? "/admin/reports" : `/admin/reports?f=${filter.value}`,
          label: (
            <>
              {filter.label}
              {filter.value === "top" && topCount > 0 ? ` (${topCount})` : ""}
              {filter.value === "late" && lateCount > 0 ? ` (${lateCount})` : ""}
            </>
          ),
        }))}
      />

      {shown.length === 0 ? (
        <AdminEmpty
          icon={<IconFlag3 stroke={1.5} />}
          title="Nothing here"
          description="The queue is clear for this filter."
        />
      ) : (
        <AdminCard as="ul">
          {shown.map((item) => (
            <QueueRow key={item.key} item={item} />
          ))}
        </AdminCard>
      )}
    </div>
  );
}

function QueueRow({ item }: { item: QueueItem }) {
  const who = item.subject.username
    ? `@${item.subject.username}`
    : item.subject.id
      ? `user ${item.subject.id.slice(0, 8)}`
      : null;
  return (
    <li>
      <AdminRowLink
        href={`/admin/reports/${item.kind}/${encodeURIComponent(item.id)}`}
        tone={item.top || item.underage ? "urgent" : undefined}
        className="py-3.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <KindLabel>{item.label}</KindLabel>
          {item.top && <Pill tone="urgent">Top priority</Pill>}
          <SlaTimer createdAt={item.createdAt} />
        </div>
        <div className="text-ui-lg font-medium text-ink">{item.title}</div>
        {item.reason && <div className="line-clamp-1 text-ui text-ink">{item.reason}</div>}
        {item.snippet && (
          <p className="line-clamp-2 break-words font-reading text-body-sm text-pencil">{item.snippet}</p>
        )}
        <Meta>
          {who && <span>about {who}</span>}
          <span>
            {item.reporter
              ? `reported by ${item.reporter.username ? `@${item.reporter.username}` : "a user"}`
              : "automatic"}
          </span>
        </Meta>
      </AdminRowLink>
    </li>
  );
}
