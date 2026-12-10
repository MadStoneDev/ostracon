"use client";

import * as React from "react";
import Link from "next/link";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import Switch from "@/components/ui/switch";

/**
 * Settings building blocks (Settings.dc.html): an uppercase label over a
 * sheet card of 56px rows. Rows link to a sub-page ("Who can message me ·
 * People I follow ›"), hold a switch, or hold a control.
 */

export function SettingsSection({
  title,
  id,
  children,
  footer,
}: {
  title: string;
  id?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const headingId = id ?? `settings-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="mx-1 text-label uppercase text-pencil">
        {title}
      </h2>
      <div className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
        {children}
      </div>
      {footer && <div className="mx-1 text-ui-xs leading-relaxed text-pencil">{footer}</div>}
    </section>
  );
}

const rowBase = "flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-ui-lg text-ink";

/** A row that opens something: a link (href) or a button (onClick). */
export function SettingsLinkRow({
  label,
  hint,
  value,
  href,
  onClick,
  danger,
  icon,
  disabled,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  value?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  danger?: boolean;
  icon?: React.ReactNode;
  disabled?: boolean;
}) {
  const inner = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        {icon && <span className="shrink-0 text-pencil [&_svg]:size-5">{icon}</span>}
        <span className="flex min-w-0 flex-col gap-0.5 text-left">
          <span className={cn(danger && "text-coral-ink")}>{label}</span>
          {hint && <span className="text-ui-xs text-pencil">{hint}</span>}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-ui text-pencil">
        {value}
        {(href || onClick) && !danger && <IconChevronRight size={16} aria-hidden="true" />}
      </span>
    </>
  );
  const cls = cn(rowBase, "transition-colors duration-160 ease-out hover:bg-paper/70", disabled && "pointer-events-none opacity-60");
  if (href) {
    return (
      <Link href={href} className={cls} aria-disabled={disabled || undefined}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(cls, "w-full")} disabled={disabled}>
        {inner}
      </button>
    );
  }
  return <div className={rowBase}>{inner}</div>;
}

/** A row with a switch; the whole row is the switch's label. */
export function SettingsSwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
  error,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  error?: string | null;
}) {
  return (
    <div className={cn(rowBase, "min-h-[60px]", disabled && "opacity-60")}>
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
        <span>{label}</span>
        {hint && (
          <span id={`${id}-hint`} className="text-ui-xs text-pencil">
            {hint}
          </span>
        )}
        {error && (
          <span role="alert" className="text-ui-xs text-destructive">
            {error}
          </span>
        )}
      </label>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="-mr-1.5"
      />
    </div>
  );
}

/** A row holding any control (a select, a button). */
export function SettingsControlRow({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(rowBase, "flex-wrap")}>
      <label htmlFor={htmlFor} className="flex min-w-0 flex-col gap-0.5">
        <span>{label}</span>
        {hint && <span className="text-ui-xs text-pencil">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

/** A settings sub-page's heading, with the way back to Settings. */
export function SettingsPageHeader({
  title,
  description,
  back = "/settings",
}: {
  title: string;
  description?: React.ReactNode;
  back?: string;
}) {
  return (
    <header className="flex flex-col gap-1 pb-2 pt-2">
      <Link
        href={back}
        className="press -ml-2 inline-flex min-h-tap w-fit items-center gap-1 rounded-pill pl-1 pr-3 text-ui text-pencil hover:bg-sand hover:text-ink"
      >
        <IconChevronLeft size={18} aria-hidden="true" />
        Settings
      </Link>
      {/* The TopBar names the page on phones. */}
      <h1 className="hidden font-reading text-h1 font-medium lg:block">{title}</h1>
      {description && <p className="text-ui text-pencil">{description}</p>}
    </header>
  );
}

/** "Saving…" / "Saved" for settings that save as you change them. */
export function SaveStatus({ status }: { status: "idle" | "saving" | "saved" | "error" }) {
  return (
    <p aria-live="polite" className={cn("min-h-5 text-ui-xs", status === "error" ? "text-destructive" : "text-pencil")}>
      {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Couldn't save. Check your connection and try again." : ""}
    </p>
  );
}

/** The settings pages' column. */
export function SettingsPage({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-[18px] pb-7">{children}</div>;
}
