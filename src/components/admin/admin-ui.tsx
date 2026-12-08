import * as React from "react";
import Link from "next/link";
import { IconChevronRight } from "@tabler/icons-react";

import { cn } from "@/lib/utils";

/**
 * Admin building blocks, on the E.1 tokens (DESIGN.md): no board exists for
 * the admin, so it follows the system. Phone-first and one-handed: 44px+
 * targets, actions at the bottom, cards of rows rather than wide tables.
 *
 * Tones: "urgent" is coral-ink (top priority, over 20 hours), "due" the calm
 * amber (over 12 hours), "ok" plain. All pairs pass 4.5:1 in both themes
 * (src/lib/design-tokens.test.mjs).
 */

export type Tone = "neutral" | "urgent" | "due" | "good" | "accent";

const PILL_TONE: Record<Tone, string> = {
  neutral: "bg-sand text-ink",
  urgent: "border border-coral-ink/60 bg-sheet text-coral-ink",
  due: "bg-amber-tint text-amber-ink",
  good: "border border-rule-strong bg-sheet text-ink",
  accent: "bg-coral-tint text-ink",
};

/** A small status pill: 24px, uppercase-free, tabular numbers. */
export function Pill({
  tone = "neutral",
  icon,
  children,
  className,
  title,
}: {
  tone?: Tone;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1 whitespace-nowrap rounded-pill px-2.5 text-ui-xs font-semibold tabular-nums [&_svg]:size-3.5 [&_svg]:shrink-0",
        PILL_TONE[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** The kind label on queue items ("Post report", "DM flag"). */
export function KindLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-label uppercase text-pencil">{children}</span>;
}

/** Page header: a Newsreader title, a one-line description, optional extras on the right. */
export function AdminHeader({
  title,
  description,
  children,
  back,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** A back link above the title ("Queue", "Users"). */
  back?: { href: string; label: string };
}) {
  return (
    <header className="flex flex-col gap-3">
      {back && (
        <Link
          href={back.href}
          className="press -ml-2 inline-flex min-h-tap w-fit items-center gap-1 rounded-pill px-2 text-ui font-medium text-coral-ink hover:bg-sheet"
        >
          <IconChevronRight size={16} className="rotate-180" aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-reading text-h1 font-medium text-ink">{title}</h1>
          {description && <p className="text-ui text-pencil">{description}</p>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}

/** A labelled group: uppercase label, then a sheet card (or bare content with `bare`). */
export function AdminSection({
  title,
  action,
  children,
  bare,
  footer,
  className,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  bare?: boolean;
  footer?: React.ReactNode;
  className?: string;
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div className="mx-1 flex items-center justify-between gap-2">
        <h2 id={id} className="text-label uppercase text-pencil">
          {title}
        </h2>
        {action}
      </div>
      {bare ? children : <AdminCard>{children}</AdminCard>}
      {footer && <div className="mx-1 text-ui-xs leading-relaxed text-pencil">{footer}</div>}
    </section>
  );
}

/** A flat sheet card; rows inside get sand dividers. */
export function AdminCard({
  children,
  className,
  as: As = "div",
  padded,
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "ul" | "ol" | "section";
  /** Pad the card itself (for free content, not rows). */
  padded?: boolean;
}) {
  return (
    <As
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-card border border-rule bg-sheet text-ink [&>*+*]:border-t [&>*+*]:border-sand",
        padded && "gap-3 p-4 [&>*+*]:border-t-0",
        className,
      )}
    >
      {children}
    </As>
  );
}

/** A row that opens something: the whole row is the target (min 56px). */
export function AdminRowLink({
  href,
  children,
  tone,
  className,
}: {
  href: string;
  children: React.ReactNode;
  /** A coral-ink edge for urgent rows. */
  tone?: "urgent";
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-160 ease-out hover:bg-paper/70 focus-visible:-outline-offset-2",
        tone === "urgent" && "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-coral-ink",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
      <IconChevronRight size={18} className="shrink-0 text-pencil" aria-hidden="true" />
    </Link>
  );
}

/** A plain row (no link). */
export function AdminRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex min-h-14 min-w-0 flex-col gap-1 px-4 py-3", className)}>{children}</div>;
}

/** One figure: label, Newsreader number, hint. A link when given href. */
export function StatTile({
  icon,
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  icon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "neutral" | "urgent" | "due";
  href?: string;
}) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-label uppercase text-pencil [&_svg]:size-4">
        {icon && (
          <span
            className={cn(
              "shrink-0",
              tone === "urgent" ? "text-coral-ink" : tone === "due" ? "text-amber-ink" : "text-pencil",
            )}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        {label}
      </span>
      <span
        className={cn(
          "font-reading text-display font-medium tabular-nums",
          tone === "urgent" ? "text-coral-ink" : "text-ink",
        )}
      >
        {value}
      </span>
      {hint && (
        <span className={cn("text-ui-sm", tone === "due" ? "text-amber-ink" : "text-pencil")}>{hint}</span>
      )}
    </>
  );
  const cls = cn(
    "flex min-h-[7.5rem] min-w-0 flex-col justify-between gap-1 rounded-card border bg-sheet p-4",
    tone === "urgent" ? "border-coral-ink/50" : tone === "due" ? "border-amber-ink/40" : "border-rule",
  );
  return href ? (
    <Link href={href} className={cn(cls, "press-card transition-colors duration-160 ease-out hover:border-rule-strong")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Nothing to show: a quiet line in a card. */
export function AdminEmpty({
  icon,
  title,
  description,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-rule bg-sheet/60 px-6 py-12 text-center">
      {icon && (
        <span className="text-pencil [&_svg]:size-7" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="text-ui-lg font-medium text-ink">{title}</p>
      {description && <p className="text-ui text-pencil">{description}</p>}
    </div>
  );
}

/** Meta line: small pencil text, separated items. */
export function Meta({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap gap-x-3 gap-y-0.5 text-ui-sm text-pencil", className)}>{children}</div>;
}

/** Inline link in admin text (coral-ink, underlined on hover). */
export function AdminLink({
  href,
  children,
  external,
  className,
}: {
  href: string;
  children: React.ReactNode;
  external?: boolean;
  className?: string;
}) {
  const cls = cn("font-medium text-coral-ink underline-offset-2 hover:underline", className);
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/**
 * The thumb zone: actions stuck to the bottom of the screen on phones (above
 * the bottom nav), in flow on desktop. Pages using it leave room at the end.
 */
export function StickyActions({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 rounded-card-lg border border-rule bg-sheet/95 p-3 shadow-pop backdrop-blur supports-[backdrop-filter]:bg-sheet/85 lg:bottom-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Field classes for native selects in admin forms (matches Input). */
export const adminSelect =
  "h-11 w-full rounded-field border border-rule-strong bg-sheet px-3 text-ui-lg text-ink focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50";

/** A data table for wide screens only; pair with a row list for phones. */
export function AdminTable({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-card border border-rule bg-sheet", className)}>
      <table className="w-full text-ui [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:text-label [&_th]:uppercase [&_th]:text-pencil [&_tbody_tr]:border-t [&_tbody_tr]:border-sand">
        {children}
      </table>
    </div>
  );
}
