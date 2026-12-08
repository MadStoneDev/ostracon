import Link from "next/link";
import type { UserHistory } from "@/lib/admin/context";
import { SUBSCRIBER_STATE_LABELS } from "@/lib/admin/subscriber-state";
import { Pill } from "@/components/admin/admin-ui";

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
    <section className="flex flex-col gap-4 rounded-card border border-rule bg-sheet p-4 text-ink">
      <div className="flex items-center gap-3">
        <div className="size-11 shrink-0 overflow-hidden rounded-full bg-sand">
          {p.avatarUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {linkToUser ? (
              <Link
                href={`/admin/users/${p.id}`}
                className="tap-extend text-ui-lg font-semibold text-coral-ink underline-offset-2 hover:underline"
              >
                @{p.username}
              </Link>
            ) : (
              <span className="text-ui-lg font-semibold">@{p.username}</span>
            )}
            <Pill tone={status === "banned" ? "urgent" : status === "suspended" ? "due" : "good"}>{status}</Pill>
            {(p.isAdmin || p.isModerator) && <Pill tone="accent">{p.isAdmin ? "admin" : "mod"}</Pill>}
          </div>
          <div className="text-ui-sm text-pencil">
            Joined {when(p.createdAt)}
            {status === "suspended" &&
              (p.suspendedUntil ? ` · suspended until ${when(p.suspendedUntil)}` : " · suspended until lifted")}
          </div>
          {showEmail && history.email && <div className="break-all text-ui-sm text-pencil">{history.email}</div>}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Warnings" value={history.warnings.length} warn={history.warnings.length > 0} />
        <Stat
          label="Reports against"
          value={history.reportsAgainst.total}
          hint={history.reportsAgainst.open ? `${history.reportsAgainst.open} open` : undefined}
          warn={history.reportsAgainst.open > 0}
        />
        <Stat label="Reports made" value={history.reportsBy.total} hint={history.reportsBy.open ? `${history.reportsBy.open} open` : undefined} />
        <div className="flex flex-col gap-0.5 rounded-field bg-paper p-3">
          <dt className="text-label uppercase text-pencil">Ostracon+</dt>
          <dd className="text-ui-lg font-semibold">
            {history.subscription ? SUBSCRIBER_STATE_LABELS[history.subscription.state] : "None"}
          </dd>
        </div>
      </dl>

      {history.warnings.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-label uppercase text-pencil">Warnings</h3>
          <ul className="flex flex-col gap-1.5 text-ui">
            {history.warnings.map((w) => (
              <li key={w.id} className="flex flex-col gap-0.5 rounded-field bg-amber-tint px-3 py-2 text-ink">
                <div>{w.rule ? `Rule: ${w.rule}` : w.reason}</div>
                {w.note && <div className="whitespace-pre-wrap text-ui-sm">Note: {w.note}</div>}
                <div className="text-ui-xs text-amber-ink">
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
        <div className="flex flex-col gap-1.5">
          <h3 className="text-label uppercase text-pencil">Staff actions</h3>
          <ul className="flex flex-col divide-y divide-sand text-ui-sm">
            {history.recentActions.map((a, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 gap-y-0.5 py-1.5">
                <span className="font-mono text-ui-xs text-ink">{a.action}</span>
                {a.reason && <span className="text-ink">“{a.reason}”</span>}
                <span className="ml-auto text-pencil">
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
    <div className={`flex flex-col gap-0.5 rounded-field p-3 ${warn ? "bg-amber-tint" : "bg-paper"}`}>
      <dt className={`text-label uppercase ${warn ? "text-amber-ink" : "text-pencil"}`}>{label}</dt>
      <dd className="font-reading text-h2 font-medium tabular-nums">{value}</dd>
      {hint && <dd className={`text-ui-xs ${warn ? "text-amber-ink" : "text-pencil"}`}>{hint}</dd>}
    </div>
  );
}
