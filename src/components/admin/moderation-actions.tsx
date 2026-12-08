"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  IconAlertTriangle,
  IconBan,
  IconCheck,
  IconClockPause,
  IconPhotoOff,
  IconTrash,
  IconUserCheck,
} from "@tabler/icons-react";
import {
  banUser,
  removeContent,
  removeFlaggedImage,
  resolveReport,
  setAccountStatus,
  suspendUser,
  warnUser,
  type QueueRef,
  type WarningRule,
} from "@/actions/admin-actions";
import { SITE_RULES } from "@/lib/site-rules";
import { SUSPENSION_OPTIONS } from "@/lib/admin/queue-policy";
import { toast } from "@/hooks/use-toast";

/**
 * One-tap moderation actions, sized for a thumb. Used on the item view
 * (/admin/reports/[kind]/[id]) and the user view (/admin/users/[id]). Sticks
 * above the bottom nav on phones. Every action writes the audit log; taken
 * from an item, it also resolves the item.
 */
export default function ModerationActions({
  item,
  open = true,
  subject,
  content,
  canRemoveImage,
  currentStatus,
  backHref,
  communityRules,
}: {
  item?: QueueRef;
  open?: boolean;
  subject?: { id: string; username: string | null } | null;
  content?: { type: "post" | "comment" | "message"; id: string } | null;
  canRemoveImage?: boolean;
  currentStatus?: string;
  /** Where to go after resolving an item. */
  backHref?: string;
  /** The post's community and its rules, offered when warning. */
  communityRules?: { id: string; name: string; rules: string[] } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [choosingSuspension, setChoosingSuspension] = useState(false);
  const [choosingRule, setChoosingRule] = useState(false);
  // "site:<id>" or "community:<index>"
  const [ruleChoice, setRuleChoice] = useState("");
  // The site rule a suspension is for (optional; the user sees it).
  const [suspendRule, setSuspendRule] = useState("");
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const who = subject?.username ? `@${subject.username}` : "this user";

  const run = (
    label: string,
    fn: () => Promise<{ success: boolean; error?: string }>,
    leave = !!item,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.success) {
        toast({ title: res.error || "Failed", variant: "destructive" });
        return;
      }
      toast({ title: label });
      setNote("");
      setChoosingSuspension(false);
      setChoosingRule(false);
      setRuleChoice("");
      setSuspendRule("");
      if (leave && backHref) router.push(backHref);
      else router.refresh();
    });


  // Thumb-sized (48px), full-width in a two-column grid. Tones: ink for
  // the main action, calm amber for warn/suspend, coral-ink for removals,
  // destructive fill for a ban.
  const btn =
    "press flex min-h-12 items-center justify-center gap-2 rounded-pill px-3 text-ui font-semibold disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0";
  const tone = {
    main: "bg-ink text-paper hover:bg-ink/90",
    caution: "bg-amber-tint text-amber-ink hover:bg-amber-tint/80",
    remove: "border border-coral-ink/60 bg-sheet text-coral-ink hover:bg-paper",
    ban: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
    quiet: "bg-sand text-ink hover:bg-rule",
    outline: "border border-rule-strong bg-sheet text-ink hover:bg-sand",
  };
  const field =
    "w-full rounded-field border border-rule-strong bg-sheet px-3 text-ui-lg text-ink focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50";

  return (
    <div
      role="region"
      aria-label="Moderation actions"
      className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mt-4 rounded-card-lg border border-rule bg-sheet/95 p-3 shadow-pop backdrop-blur supports-[backdrop-filter]:bg-sheet/85 lg:bottom-4"
    >
      <textarea
        ref={noteRef}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          choosingRule
            ? "Note for the user (optional; they see it with the rule)"
            : choosingSuspension
              ? "Note for the user (optional; they see it on the suspension page)"
              : subject
              ? "Reason or note (shown in the audit log)"
              : "Optional note…"
        }
        rows={2}
        maxLength={1000}
        disabled={pending}
        aria-label="Note"
        className={`${field} min-h-[4.5rem] resize-none py-2.5`}
      />

      {choosingRule && subject ? (
        <div className="mt-2 grid gap-2">
          <label htmlFor="warn-rule" className="text-ui-sm font-semibold text-ink">
            Warn {who} for breaking…
          </label>
          <select
            id="warn-rule"
            value={ruleChoice}
            onChange={(e) => setRuleChoice(e.target.value)}
            disabled={pending}
            className={`${field} h-11`}
          >
            <option value="">Choose the rule…</option>
            {communityRules && communityRules.rules.length > 0 && (
              <optgroup label={`${communityRules.name} rules`}>
                {communityRules.rules.map((r, i) => (
                  <option key={`c-${i}`} value={`community:${i}`}>
                    {r}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Ostracon rules">
              {SITE_RULES.map((r) => (
                <option key={r.id} value={`site:${r.id}`}>
                  {r.title}
                </option>
              ))}
            </optgroup>
          </select>
          <p className="text-ui-xs text-pencil">
            They see the rule and your note (above) in a banner, plus a notification.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending || !ruleChoice}
              onClick={() => {
                let rule: WarningRule | null = null;
                if (ruleChoice.startsWith("site:")) {
                  rule = { source: "site", ruleId: ruleChoice.slice(5) };
                } else if (ruleChoice.startsWith("community:") && communityRules) {
                  const r = communityRules.rules[Number(ruleChoice.slice(10))];
                  if (r) rule = { source: "community", communityId: communityRules.id, rule: r };
                }
                if (!rule) return;
                run(`Warned ${who}`, () => warnUser(subject.id, rule, note || undefined, item));
              }}
              className={`${btn} ${tone.caution}`}
            >
              <IconAlertTriangle stroke={1.5} aria-hidden="true" /> Send warning
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setChoosingRule(false)}
              className={`${btn} ${tone.quiet}`}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : choosingSuspension && subject ? (
        <div className="mt-2 grid gap-2">
          <label htmlFor="suspend-rule" className="text-ui-sm font-semibold text-ink">
            Rule broken (they see it, with your note)
          </label>
          <select
            id="suspend-rule"
            value={suspendRule}
            onChange={(e) => setSuspendRule(e.target.value)}
            disabled={pending}
            className={`${field} h-11`}
          >
            <option value="">No specific rule</option>
            {SITE_RULES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
          <p className="text-ui-sm font-semibold text-ink">Suspend {who} for…</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {SUSPENSION_OPTIONS.map((o) => (
              <button
                key={o.label}
                type="button"
                disabled={pending}
                onClick={() =>
                  run(`Suspended ${who}`, () => suspendUser(subject.id, o.hours, note, item, suspendRule || undefined))
                }
                className={`${btn} ${tone.caution}`}
              >
                {o.label}
              </button>
            ))}
            <button
              type="button"
              disabled={pending}
              onClick={() => setChoosingSuspension(false)}
              className={`${btn} ${tone.quiet}`}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {item && open && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run("Resolved", () => resolveReport(item.kind, item.id, note || undefined))
              }
              className={`${btn} ${tone.main}`}
            >
              <IconCheck stroke={1.5} aria-hidden="true" /> Resolve
            </button>
          )}
          {content && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Remove this ${content.type}? It's hidden everywhere and kept for the record.`)) return;
                run(`${content.type[0].toUpperCase()}${content.type.slice(1)} removed`, () =>
                  removeContent(content, { reason: note, item }),
                );
              }}
              className={`${btn} ${tone.remove}`}
            >
              <IconTrash stroke={1.5} aria-hidden="true" /> Remove {content.type}
            </button>
          )}
          {item?.kind === "image" && canRemoveImage && open && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (
                  !confirm(
                    "Remove this image? It's deleted from storage and from every profile, photo, community and message using it. This can't be undone.",
                  )
                ) {
                  return;
                }
                run("Image removed", () => removeFlaggedImage(item.id, note || undefined));
              }}
              className={`${btn} ${tone.remove}`}
            >
              <IconPhotoOff stroke={1.5} aria-hidden="true" /> Remove image
            </button>
          )}
          {subject && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setChoosingSuspension(false);
                  setChoosingRule(true);
                }}
                className={`${btn} ${tone.caution}`}
              >
                <IconAlertTriangle stroke={1.5} aria-hidden="true" /> Warn
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setChoosingRule(false);
                  setChoosingSuspension(true);
                }}
                className={`${btn} ${tone.caution}`}
              >
                <IconClockPause stroke={1.5} aria-hidden="true" /> Suspend…
              </button>
              {currentStatus !== "banned" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!confirm(`Ban ${who}? They can still appeal.`)) return;
                    run(`Banned ${who}`, () => banUser(subject.id, note, item));
                  }}
                  className={`${btn} ${tone.ban}`}
                >
                  <IconBan stroke={1.5} aria-hidden="true" /> Ban
                </button>
              )}
              {currentStatus && currentStatus !== "active" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(
                      `Reinstated ${who}`,
                      () => setAccountStatus(subject.id, "active", note || undefined),
                      false,
                    )
                  }
                  className={`${btn} ${tone.outline}`}
                >
                  <IconUserCheck stroke={1.5} aria-hidden="true" /> Reinstate
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
