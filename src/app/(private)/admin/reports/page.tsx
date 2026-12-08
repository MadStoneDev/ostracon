import Link from "next/link";
import { IconFlag3, IconChevronRight } from "@tabler/icons-react";
import { requireAdminContext } from "@/utils/admin";
import { loadQueue, type QueueItem } from "@/lib/admin/queue";
import { ageMs, isOverdueForSummary, nowMs, slaLevel } from "@/lib/admin/queue-policy";
import SlaTimer from "@/components/admin/sla-timer";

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
    <div className="grid gap-4 min-w-0">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Queue</h1>
          <p className="text-sm opacity-60">
            Everything waiting, top priority first, then oldest. Target: 24 hours.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap text-sm">
          <span className="px-3 py-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800">
            {items.length} open
          </span>
          {topCount > 0 && (
            <span className="px-3 py-1.5 rounded-full bg-rose-600 text-white font-semibold">
              {topCount} top priority
            </span>
          )}
          {overdueCount > 0 && (
            <span className="px-3 py-1.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold">
              {overdueCount} over 20h
            </span>
          )}
        </div>
      </header>

      <nav className="flex gap-2 overflow-x-auto -mx-1 px-1">
        {FILTERS.map((filter) => (
          <Link
            key={filter.value}
            href={filter.value === "all" ? "/admin/reports" : `/admin/reports?f=${filter.value}`}
            className={`px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap ${
              f === filter.value
                ? "bg-primary text-light"
                : "bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700"
            }`}
          >
            {filter.label}
            {filter.value === "top" && topCount > 0 ? ` (${topCount})` : ""}
            {filter.value === "late" && lateCount > 0 ? ` (${lateCount})` : ""}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconFlag3 size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">Nothing here. 🎉</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {shown.map((item) => (
            <QueueRow key={item.key} item={item} />
          ))}
        </ul>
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
      <Link
        href={`/admin/reports/${item.kind}/${encodeURIComponent(item.id)}`}
        className={`flex items-center gap-3 p-4 rounded-xl border transition-colors active:scale-[0.99] ${
          item.top
            ? "border-rose-600 border-2 bg-rose-500/10 hover:border-rose-700"
            : item.underage
              ? "border-rose-500/60 bg-rose-500/5 hover:border-rose-500"
              : "border-neutral-200 dark:border-neutral-800 hover:border-primary/40"
        }`}
      >
        <div className="flex-1 min-w-0 grid gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide bg-neutral-200/70 dark:bg-neutral-800">
              {item.label}
            </span>
            <SlaTimer createdAt={item.createdAt} />
          </div>
          <div className="text-sm font-semibold">{item.title}</div>
          {item.reason && <div className="text-xs opacity-70 line-clamp-1">{item.reason}</div>}
          {item.snippet && (
            <p className="text-xs opacity-60 line-clamp-2 break-words">{item.snippet}</p>
          )}
          <div className="text-xs opacity-60 flex gap-x-3 flex-wrap">
            {who && <span>about {who}</span>}
            <span>
              {item.reporter
                ? `reported by ${item.reporter.username ? `@${item.reporter.username}` : "a user"}`
                : "automatic"}
            </span>
          </div>
        </div>
        <IconChevronRight size={20} className="opacity-40 flex-shrink-0" />
      </Link>
    </li>
  );
}
