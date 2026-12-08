import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";

/**
 * The frame for sign-in, profile setup and the system pages (lock screen,
 * unavailable, suspended, under 21, not found, errors): the logo at the top,
 * one centred column on paper, and quiet footer links. No app navigation:
 * these pages stand on their own.
 */
export function SystemPage({
  children,
  width = "narrow",
  footer = true,
  logoHref = "/",
  className,
}: {
  children: React.ReactNode;
  width?: "narrow" | "medium";
  footer?: boolean;
  /** Where the logo goes; null makes it plain (the lock screen). */
  logoHref?: string | null;
  className?: string;
}) {
  return (
    <div data-system-page className="flex min-h-dvh flex-grow flex-col bg-paper">
      <header className="flex h-16 items-center px-gutter md:px-8">
        {logoHref ? (
          <Link href={logoHref} className="press -ml-1 flex min-h-tap items-center rounded-pill px-1" aria-label="Ostracon home">
            <Logo />
          </Link>
        ) : (
          <Logo />
        )}
      </header>
      <main
        className={cn(
          "mx-auto flex w-full flex-grow flex-col justify-center px-gutter pb-10 pt-4 sm:pt-10",
          width === "narrow" ? "max-w-[26rem]" : "max-w-[34rem]",
          className,
        )}
      >
        {children}
      </main>
      {footer && (
        <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-gutter pb-6 text-ui-sm text-pencil">
          <Link href="/support" className="tap-extend hover:text-ink">
            Support
          </Link>
          <Link href="/terms-of-service" className="tap-extend hover:text-ink">
            Terms
          </Link>
          <Link href="/privacy-policy" className="tap-extend hover:text-ink">
            Privacy
          </Link>
          <span>© {new Date().getFullYear()} Ostracon</span>
        </footer>
      )}
    </div>
  );
}

/** A heading in Newsreader with an optional line under it. */
export function SystemHeading({
  title,
  children,
  icon,
  id,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {icon && (
        <span aria-hidden="true" className="mb-2 grid size-14 place-items-center rounded-full bg-sand text-ink [&_svg]:size-7">
          {icon}
        </span>
      )}
      <h1 id={id} className="font-reading text-h1 font-medium text-ink sm:text-[2rem] sm:leading-[1.15]">
        {title}
      </h1>
      {children && <div className="text-ui-lg leading-relaxed text-pencil">{children}</div>}
    </div>
  );
}

/** A raised card on paper, for forms and details. */
export function SystemCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-card-lg border border-rule bg-sheet p-5 shadow-raised sm:p-6", className)}>
      {children}
    </div>
  );
}

/** One fact in a card: "ENDS" / "Friday 12 December, 3:00 pm". */
export function SystemFact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-label uppercase text-pencil">{label}</dt>
      <dd className="text-ui-lg text-ink">{children}</dd>
    </div>
  );
}
