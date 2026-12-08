import Link from "next/link";
import type { UserHistory } from "@/lib/admin/context";
import { SUBSCRIBER_STATE_LABELS } from "@/lib/admin/subscriber-state";

function when(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Status, warnings, reports for and against, Ostracon+ and recent actions. */
export default function UserHistoryPanel({
  history,
  showEmail = false,
  linkToUser = true,
}: {
  history: UserHistory;
  showEmail?: boolean;
  linkToUser?: boolean;
}) {
  const p = history.profile;
  const status = p.status;
  return (
    <section className="grid gap-3 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden flex-shrink-0">
          {p.avatarUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.avatarUrl} alt="" className="w-full h-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {linkToUser ? (
              <Link href={`/admin/users/${p.id}`} className="font-semibold text-primary hover:underline">
                @{p.username}
              </Link>
            ) : (
              <span className="font-semibold">@{p.username}</span>
            )}
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${
                status === "banned"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  : status === "suspended"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {status}
            </span>
            {(p.isAdmin || p.isModerator) && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-primary/10 text-primary">
                {p.isAdmin ? "admin" : "mod"}
              </span>
            )}
          </div>
          <div className="text-xs opacity-60">
            Joined {when(p.createdAt)}
            {status === "suspended" &&
              (p.suspendedUntil ? ` · suspended until ${when(p.suspendedUntil)}` : " · suspended until lifted")}
          </div>
          {showEmail && history.email && (
            <div className="text-xs opacity-70 break-all">{history.email}</div>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <Stat label="Warnings" value={history.warnings.length} warn={history.warnings.length > 0} />
        <Stat
          label="Reports against"
          value={history.reportsAgainst.total}
          hint={history.reportsAgainst.open ? `${history.reportsAgainst.open} open` : undefined}
          warn={history.reportsAgainst.open > 0}
        />
        <Stat label="Reports made" value={history.reportsBy.total} hint={history.reportsBy.open ? `${history.reportsBy.open} open` : undefined} />
        <div className="p-2 rounded-lg bg-neutral-100 dark:bg-neutral-800/60">
          <dt className="text-[10px] uppercase tracking-wide opacity-60">Ostracon+</dt>
          <dd className="text-sm font-semibold">
            {history.subscription ? SUBSCRIBER_STATE_LABELS[history.subscription.state] : "None"}
          </dd>
        </div>
      </dl>

      {history.warnings.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide opacity-60 mb-1">Warnings</h3>
          <ul className="grid gap-1 text-sm">
            {history.warnings.map((w) => (
              <li key={w.id} className="px-3 py-2 rounded-lg bg-amber-500/10">
                <div>{w.rule ? `Rule: ${w.rule}` : w.reason}</div>
                {w.note && <div className="text-xs opacity-80 whitespace-pre-wrap">Note: {w.note}</div>}
                <div className="text-xs opacity-60">
                  {when(w.createdAt)}
                  {w.issuedBy ? ` · @${w.issuedBy}` : ""}
                  {w.acknowledged ? " · seen" : " · not seen yet"}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {history.recentActions.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide opacity-60 mb-1">Staff actions</h3>
          <ul className="grid gap-1 text-xs">
            {history.recentActions.map((a, i) => (
              <li key={i} className="flex gap-2 flex-wrap">
                <span className="font-mono">{a.action}</span>
                {a.reason && <span className="opacity-80">“{a.reason}”</span>}
                <span className="opacity-50 ml-auto">
                  {when(a.createdAt)}
                  {a.actor ? ` · @${a.actor}` : " · system"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: number;
  hint?: string;
  warn?: boolean;
}) {
  return (
    <div className={`p-2 rounded-lg ${warn ? "bg-amber-500/10" : "bg-neutral-100 dark:bg-neutral-800/60"}`}>
      <dt className="text-[10px] uppercase tracking-wide opacity-60">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
      {hint && <dd className="text-[10px] opacity-70">{hint}</dd>}
    </div>
  );
}
