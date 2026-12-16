import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { IconBrandApple, IconBrandGooglePlay, IconWorld } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/utils/supabase/server";
import { PLUS_COMING_SOON } from "@/lib/plus";
import { ABOUT_SAFETY, ABOUT_SUMMARY, ABOUT_TAGLINE, ABOUT_WAYS } from "@/lib/about";
import { ExamplePosts } from "@/components/system/example-posts";
import { MEMBERS_ONLY_NOTE } from "@ostracon/shared/post-rules";

export const metadata: Metadata = {
  title: "Ostracon · Put it down somewhere",
  description: `${ABOUT_SUMMARY} Only signed-in members can read posts. 21+.`,
  robots: { index: true, follow: true },
  alternates: { canonical: "/" },
  openGraph: {
    title: "Ostracon · Put it down somewhere",
    description:
      "A quiet place to write what's on your mind. Only signed-in members can read posts. Looked after, and for adults 21 and over.",
    type: "website",
  },
};

const sectionLabel = "text-label uppercase text-coral-ink";
const navLink =
  "tap-extend rounded-pill px-2 py-1 text-ui-lg text-ink underline-offset-4 hover:text-coral-ink hover:underline";

/**
 * The landing page for people who aren't signed in (Landing.dc.html): hero
 * with an everyday post, a vent and a serial story (illustrations), how it
 * works (Post, Threads & stories, Your people), who can read what and the
 * safety section (F.30: members only, never "private by default"), a
 * neutral Ostracon+ line (no prices until Phase G, F.31), the app store
 * placeholders and the footer. The words come from src/lib/about.ts, as
 * /info's and the store listing's do.
 */
export default async function Landing() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/explore");

  return (
    <div data-full-bleed className="flex flex-grow flex-col bg-paper text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-sheet focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      <nav
        aria-label="Ostracon"
        className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-gutter py-5 md:px-10"
      >
        <Link href="/" aria-label="Ostracon home" className="press -ml-1 flex min-h-tap items-center rounded-pill px-1">
          <Logo size={34} />
        </Link>
        <div className="flex items-center gap-1 sm:gap-3">
          <a href="#how" className={cn(navLink, "hidden md:inline")}>
            How it works
          </a>
          <a href="#safety" className={cn(navLink, "hidden md:inline")}>
            Safety
          </a>
          <Link href="/auth" className={navLink}>
            Sign in
          </Link>
          <Link href="/auth" className={buttonVariants({ variant: "accent", size: "md" })}>
            Join
          </Link>
        </div>
      </nav>

      <main id="main">
        {/* Hero */}
        <header className="mx-auto grid w-full max-w-[1200px] items-center gap-12 px-gutter pb-16 pt-8 md:px-10 md:pb-24 md:pt-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="flex flex-col gap-6">
            <h1 className="font-reading text-[3rem] font-medium leading-[1.02] tracking-[-0.025em] sm:text-[3.75rem] lg:text-hero">
              {ABOUT_TAGLINE}
            </h1>
            <p className="max-w-[36rem] font-reading text-body-lg text-pencil">
              {ABOUT_SUMMARY} People read it. Some of them say: same.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/auth" className={buttonVariants({ variant: "accent", size: "lg" })}>
                Start writing — it&apos;s free
              </Link>
              <a href="#how" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                See how it works
              </a>
            </div>
            <p className="text-ui text-pencil">21+ only · Web, iPhone and Android</p>
          </div>

          <div aria-hidden="true" className="relative mx-auto w-full max-w-[26rem] lg:mx-0">
            <ExamplePosts />
          </div>
        </header>

        {/* How it works */}
        <section id="how" aria-labelledby="how-title" className="border-y border-rule bg-sheet">
          <div className="mx-auto w-full max-w-[1200px] px-gutter py-16 md:px-10 md:py-24">
            <h2 id="how-title" className="max-w-[40rem] font-reading text-[2rem] font-medium leading-tight tracking-[-0.015em] md:text-display">
              Two ways to write. One place to be read.
            </h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {ABOUT_WAYS.map((item) => (
                <div key={item.label} className="flex flex-col gap-2 border-t border-rule pt-5">
                  <span className={sectionLabel}>{item.label}</span>
                  <h3 className="font-reading text-h2 font-medium">{item.title}</h3>
                  <p className="text-ui-lg leading-relaxed text-pencil">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Safety */}
        <section
          id="safety"
          aria-labelledby="safety-title"
          className="mx-auto grid w-full max-w-[1200px] gap-10 px-gutter py-16 md:px-10 md:py-24 lg:grid-cols-2"
        >
          <div className="flex flex-col gap-4">
            <h2 id="safety-title" className="font-reading text-[2rem] font-medium leading-tight tracking-[-0.015em] md:text-display">
              Members only. Looked after.
            </h2>
            <p className="max-w-[32rem] text-ui-lg leading-relaxed text-pencil">
              {MEMBERS_ONLY_NOTE} Each post can be Public, Followers, Mutuals or Link only. And a real person
              reviews every report.
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-rule rounded-card-lg border border-rule bg-sheet">
            {ABOUT_SAFETY.map(([strong, rest]) => (
              <li key={strong} className="px-5 py-4 text-ui-lg leading-relaxed">
                <strong className="font-semibold">{strong}</strong> <span className="text-pencil">{rest}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Ostracon+: not on sale until Phase G, so no prices or perks (F.31). */}
        <section aria-label="Ostracon+" className="border-y border-rule bg-sand/60">
          <p className="mx-auto w-full max-w-[1200px] px-gutter py-10 text-ui-lg text-pencil md:px-10">
            {PLUS_COMING_SOON} Posting, messages and safety are always free.
          </p>
        </section>
      </main>

      {/* Footer */}
      <footer id="join" className="bg-ink text-paper">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-gutter py-14 md:px-10">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <p className="font-reading text-[2rem] font-medium leading-tight tracking-[-0.015em]">
              Something on your mind?
            </p>
            <div className="flex flex-wrap gap-3">
              <StoreBadge icon={<IconBrandApple size={22} />} small="Coming soon to the" name="App Store" />
              <StoreBadge icon={<IconBrandGooglePlay size={22} />} small="Coming soon to" name="Google Play" />
              <Link
                href="/auth"
                className="press inline-flex h-[52px] items-center gap-2 rounded-pill bg-coral px-6 text-ui-lg font-semibold text-on-coral hover:bg-coral/90"
              >
                <IconWorld size={20} aria-hidden="true" />
                Use it on the web
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-paper/20 pt-6 text-ui text-paper/75">
            <Link href="/terms-of-service" className="tap-extend hover:text-paper">
              Terms
            </Link>
            <Link href="/privacy-policy" className="tap-extend hover:text-paper">
              Privacy
            </Link>
            <Link href="/support" className="tap-extend hover:text-paper">
              Support
            </Link>
            <Link href="/info" className="tap-extend hover:text-paper">
              About
            </Link>
            <span className="md:ml-auto">© {new Date().getFullYear()} Ostracon</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** An app store placeholder until the apps ship: not a link. */
function StoreBadge({ icon, small, name }: { icon: React.ReactNode; small: string; name: string }) {
  return (
    <span
      role="img"
      aria-label={`${name}: coming soon`}
      className="inline-flex h-[52px] items-center gap-2.5 rounded-[12px] border border-paper/35 px-4 text-paper/85"
    >
      {icon}
      <span className="flex flex-col leading-tight">
        <span className="text-[0.6875rem]">{small}</span>
        <span className="text-ui-lg font-semibold">{name}</span>
      </span>
    </span>
  );
}
