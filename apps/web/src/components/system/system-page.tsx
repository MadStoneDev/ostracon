import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";

/**
 * The frame for sign-in, profile setup and the system pages (lock screen,
 * unavailable, suspended, under 21, not found, errors): one column on paper,
 * vertically centred, and no app navigation: these pages stand on their own.
 *
 * Where the logo goes (SignIn, Setup and System boards):
 * - "wordmark": mark and name in the header (not found, errors).
 * - "mark": the 40px mark alone, top left (SignIn).
 * - "inline": no header; a 48px mark above the content (System).
 * - "none": no logo (Setup, which has its progress bar instead).
 *
 * `bottom` replaces the footer links with the page's own line at the foot
 * (SignIn's age and Terms line).
 */
export function SystemPage({
  children,
  width = "narrow",
  footer = true,
  logo = "wordmark",
  logoHref = "/",
  bottom,
  className,
}: {
  children: React.ReactNode;
  width?: "narrow" | "medium";
  footer?: boolean;
  logo?: "wordmark" | "mark" | "inline" | "none";
  /** Where the logo goes; null makes it plain (the lock screen). */
  logoHref?: string | null;
  bottom?: React.ReactNode;
  className?: string;
}) {
  const mark =
    logo === "wordmark" ? <Logo /> : logo === "mark" ? <Logo size={40} wordmark={false} /> : <Logo size={48} wordmark={false} />;
  const linked = (node: React.ReactNode) =>
    logoHref ? (
      <Link href={logoHref} className="press -ml-1 flex min-h-tap items-center rounded-pill px-1" aria-label="Ostracon home">
        {node}
      </Link>
    ) : (
      node
    );
  const column = width === "narrow" ? "max-w-[26rem]" : "max-w-[34rem]";

  return (
    <div data-system-page className="flex min-h-dvh flex-grow flex-col bg-paper">
      {(logo === "wordmark" || logo === "mark") && (
        <header className="flex h-16 items-center px-gutter md:px-8">{linked(mark)}</header>
      )}
      <main
        className={cn(
          "mx-auto flex w-full flex-grow flex-col justify-center px-gutter pb-10 pt-4 sm:pt-10",
          column,
          className,
        )}
      >
        {logo === "inline" && <div className="mb-4 flex">{linked(mark)}</div>}
        {children}
      </main>
      {bottom ? (
        <div className={cn("mx-auto w-full px-gutter pb-7", column)}>{bottom}</div>
      ) : (
        footer && (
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
        )
      )}
    </div>
  );
}

/**
 * A heading in Newsreader with an optional line under it: 34px on the
 * system pages and setup, 40px (`size="lg"`) on sign-in.
 */
export function SystemHeading({
  title,
  children,
  icon,
  id,
  size = "md",
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  id?: string;
  size?: "md" | "lg";
}) {
  return (
    <div className="flex flex-col gap-3.5">
      {icon && (
        <span aria-hidden="true" className="mb-2 grid size-14 place-items-center rounded-full bg-sand text-ink [&_svg]:size-7">
          {icon}
        </span>
      )}
      <h1
        id={id}
        className={cn(
          "font-reading font-medium text-ink",
          size === "lg"
            ? "text-[2.5rem] leading-[1.05] tracking-[-0.02em]"
            : "text-[2.125rem] leading-[1.1] tracking-[-0.015em]",
        )}
      >
        {title}
      </h1>
      {children && <div className="text-[1rem] leading-[1.55] text-pencil">{children}</div>}
    </div>
  );
}
