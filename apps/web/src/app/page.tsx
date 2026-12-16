import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  IconBrandApple,
  IconBrandGooglePlay,
  IconHeart,
  IconUsers,
  IconWorld,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/utils/supabase/server";
import { PLUS_PRICES } from "@/lib/plus";
import { MEMBERS_ONLY_NOTE } from "@ostracon/shared/post-rules";

export const metadata: Metadata = {
  title: "Ostracon · Put it down somewhere",
  description:
    "A quiet place to write what's on your mind: a rant about nothing, the thing you can't say out loud, or a story told one post at a time. Only signed-in members can read posts. 21+.",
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
 * The landing page for people who aren't signed in (Landing.dc.html): hero,
 * how it works (Vent, Threads & stories, Your people), who can read what and
 * the safety section (F.30: members only, never "private by default"),
 * Ostracon+ (coming soon until Phase G), the app store placeholders and the
 * footer. The sample cards are illustrations.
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
          <a href="#plus" className={cn(navLink, "hidden md:inline")}>
            Ostracon+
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
              Put it down somewhere.
            </h1>
            <p className="max-w-[36rem] font-reading text-body-lg text-pencil">
              Ostracon is a quiet place to write what&apos;s on your mind — a rant about nothing, the thing you
              can&apos;t say out loud, or a story told one post at a time. People read it. Some of them say: same.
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

          <div aria-hidden="true" className="relative mx-auto flex w-full max-w-[26rem] flex-col gap-4 lg:mx-0">
            <article className="rounded-card-lg border border-rule bg-sheet p-5 shadow-raised">
              <span className="text-ui-sm text-pencil">Posted anonymously · 14m</span>
              <p className="mt-2 font-reading text-body-sm">
                I said &ldquo;I&apos;m fine&rdquo; eleven times today. I counted. Writing it here so at least one place
                knows the real number.
              </p>
              <div className="mt-4 flex gap-2 text-ui text-ink">
                <span className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-coral-tint px-3">
                  <IconHeart size={16} /> Hug 48
                </span>
                <span className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-sand px-3">
                  <IconUsers size={16} /> Same 112
                </span>
              </div>
            </article>
            <article className="ml-auto w-[88%] rounded-card-lg border border-rule bg-sheet p-5 shadow-raised">
              <span className="text-label uppercase text-pencil">Story · Chapter 4 of 9</span>
              <p className="mt-2 font-reading text-title font-medium">The Lighthouse Keeper&apos;s Second Daughter</p>
              <span className="mt-1 block text-ui-sm text-pencil">214 following</span>
            </article>
          </div>
        </header>

        {/* How it works */}
        <section id="how" aria-labelledby="how-title" className="border-y border-rule bg-sheet">
          <div className="mx-auto w-full max-w-[1200px] px-gutter py-16 md:px-10 md:py-24">
            <h2 id="how-title" className="max-w-[40rem] font-reading text-[2rem] font-medium leading-tight tracking-[-0.015em] md:text-display">
              Two ways to write. One place to be read.
            </h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {[
                {
                  label: "Vent",
                  title: "Say it, then let it go.",
                  body: "Write under your username or flip a post to anonymous. Add a content warning when it's heavy. People can comment, or just leave a Heard, Hug, Same or Strength.",
                },
                {
                  label: "Threads & stories",
                  title: "Tell it in parts.",
                  body: "String posts into a thread, or start a Story with a cover, chapters and a contents page. Readers follow it and hear when the next chapter lands.",
                },
                {
                  label: "Your people",
                  title: "Find the ones who get it.",
                  body: "Follow writers, join communities around what you're going through or what you love to write, and message each other. People you follow can message you without a request.",
                },
              ].map((item) => (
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
            {[
              ["Adults only.", "Ostracon is for people 21 and over."],
              ["You choose who replies.", "Turn comments off on any post; block or mute anyone."],
              ["Warnings first.", "Content warnings and hidden NSFW keep heavy posts behind a tap."],
              ["Help is one tap away.", "If a post sounds like you're not safe, we show you who to call."],
            ].map(([strong, rest]) => (
              <li key={strong} className="px-5 py-4 text-ui-lg leading-relaxed">
                <strong className="font-semibold">{strong}</strong> <span className="text-pencil">{rest}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Ostracon+ */}
        <section id="plus" aria-labelledby="plus-title" className="border-y border-rule bg-sand/60">
          <div className="mx-auto grid w-full max-w-[1200px] items-center gap-10 px-gutter py-16 md:px-10 md:py-24 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
            <div className="flex flex-col gap-4">
              <span className={sectionLabel}>Ostracon+</span>
              <h2 id="plus-title" className="font-reading text-[2rem] font-medium leading-tight tracking-[-0.015em] md:text-display">
                Keep the lights on. Get a few nice things.
              </h2>
              <p className="max-w-[36rem] text-ui-lg leading-relaxed text-pencil">
                A supporter mark, profile colours and pinned posts. Story covers, scheduled posts and story stats.
                Bookmark collections, reading mode and offline stories. Posting, messages and safety are always
                free.
              </p>
            </div>
            <div className="flex flex-col gap-2 rounded-card-lg border border-rule bg-sheet p-6 shadow-raised">
              <span className="self-start rounded-pill bg-coral-tint px-3 py-1 text-ui-sm font-semibold text-ink">
                Coming soon
              </span>
              <p className="mt-2 font-reading text-display font-medium">
                {PLUS_PRICES.monthly}
                <span className="font-sans text-ui-lg font-normal text-pencil"> / month</span>
              </p>
              <p className="text-ui-lg text-pencil">or {PLUS_PRICES.yearly} a year</p>
              <p className="mt-3 text-ui text-pencil">
                Supporting opens soon. Everything you need to write, read and stay safe is free now and always.
              </p>
            </div>
          </div>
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
