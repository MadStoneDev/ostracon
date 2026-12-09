import React from "react";
import Link from "next/link";
import { IconHeartHandshake } from "@tabler/icons-react";
import ContactForm from "@/components/auth/contact-form";
import { CRISIS_RESOURCES } from "@ostracon/shared/crisis-resources";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { MIN_AGE } from "@ostracon/shared/age";
import { createClient } from "@/utils/supabase/server";

export const metadata = {
  title: "Support - Ostracon",
  description:
    "Answers to common questions, crisis resources, and how to contact the Ostracon team.",
  // A marketing page: indexed (src/lib/marketing.ts).
  robots: { index: true, follow: true },
};

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: "I can't sign in. What should I do?",
    a: (
      <>
        Ostracon signs you in with a link sent to your email; there&apos;s no
        password. Check your spam folder, and use the newest link: each link
        works once and expires after an hour. If you set up two-factor
        authentication and lost your authenticator, contact us from the email
        address on your account.
      </>
    ),
  },
  {
    q: "Why do I need to be 21?",
    a: (
      <>
        Ostracon is for adults {MIN_AGE} and over, and we ask for your date of
        birth when you create your account. It can&apos;t be changed later. If
        a moderator asks you to verify your age, reply from your signup email
        or use the form below with &ldquo;Age Verification&rdquo; as the
        reason.
      </>
    ),
  },
  {
    q: "How do I report a post, a person or a message?",
    a: (
      <>
        Use the Report option on the post, profile or message (on a message,
        long-press it or tap the ⋮ next to it). Reports go to our moderators.
        If someone is in immediate danger, call 000 (or your local emergency
        number) first.
      </>
    ),
  },
  {
    q: "How do I stop someone contacting me?",
    a: (
      <>
        Block them from their profile: they can&apos;t message you or add you
        to a group. In Settings you can also choose who may message you:
        everyone, people you follow, or nobody. Messages from people you
        don&apos;t follow arrive as requests you can
        accept or decline.
      </>
    ),
  },
  {
    q: "A moderator removed my content or suspended my account. Can I appeal?",
    a: (
      <>
        Yes. Where a decision about your content offers an appeal, follow its
        link. Otherwise, or for an account suspension, contact us with
        &ldquo;Account Issues&rdquo; as the
        reason and tell us your username.
      </>
    ),
  },
  {
    q: "How do I download or delete my data?",
    a: (
      <>
        Go to Settings, then your account section. You can download a copy of
        your data, or delete your account and everything in it. Deleting
        can&apos;t be undone. Our{" "}
        <Link href="/privacy-policy" className="font-semibold text-coral-ink underline-offset-2 hover:underline">
          Privacy Policy
        </Link>{" "}
        explains what we keep and why.
      </>
    ),
  },
  {
    q: "How do I keep my account secure?",
    a: (
      <>
        Turn on two-factor authentication in Settings → Security, and set a
        PIN to lock the app on shared devices.
      </>
    ),
  },
];

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  // Signed in: fill in their email address.
  let email: string | undefined;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    email = user?.email ?? undefined;
  } catch {
    email = undefined;
  }

  return (
    <main className="flex-grow flex flex-col h-full bg-paper text-ink">
      <section className="flex-grow px-[25px] py-10 max-w-xl">
        <h1 className="font-reading text-5xl font-semibold">Support</h1>
        <h2 className="font-reading text-xl text-pencil">
          Answers, help when you need it, and a way to reach us.
        </h2>

        {/* Crisis resources first: someone looking for help shouldn't scroll. */}
        <section
          aria-labelledby="crisis"
          className="mt-8 p-4 rounded-card border border-rule bg-sheet"
        >
          <div className="flex items-start gap-3">
            <IconHeartHandshake
              size={24}
              stroke={1.5}
              aria-hidden="true"
              className="flex-shrink-0 text-coral-ink"
            />
            <div>
              <h3 id="crisis" className="font-reading text-lg font-semibold">
                Need to talk to someone now?
              </h3>
              <p className="mt-1 text-ui text-pencil">
                If you&apos;re struggling or worried about someone, these
                services are free, confidential and available any time. Our
                team can&apos;t provide crisis support.
              </p>
              <ul className="mt-3 grid gap-2 text-ui">
                {CRISIS_RESOURCES.links.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      target={link.href.startsWith("http") ? "_blank" : undefined}
                      rel={
                        link.href.startsWith("http")
                          ? "noopener noreferrer"
                          : undefined
                      }
                      className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </a>
                    <span className="block text-ui-xs text-pencil">
                      {link.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="faq" className="mt-10">
          <h3 id="faq" className="font-reading text-2xl font-semibold">
            Common questions
          </h3>
          <div className="mt-4 grid gap-2">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-card border border-rule bg-sheet px-4"
              >
                <summary className="cursor-pointer min-h-tap py-3 text-ui-lg font-semibold list-none flex items-center justify-between gap-3 rounded-card">
                  {item.q}
                  <span
                    aria-hidden
                    className="text-pencil transition-transform duration-200 ease-out motion-reduce:transition-none group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="pb-3 text-ui text-pencil">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="contact" className="mt-10" id="contact-form">
          <h3 id="contact" className="font-reading text-2xl font-semibold">
            Contact us
          </h3>
          <p className="mt-1 text-ui text-pencil">
            Send us a message and we&apos;ll reply by email, or write to{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-semibold text-coral-ink underline-offset-2 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
          <ContactForm defaultReason={reason} defaultEmail={email} />
        </section>
      </section>

      <footer className="px-[25px] pb-4 flex flex-col justify-center items-start h-fit">
        <div className="flex gap-4 text-ui-xs">
          <Link href="/terms-of-service" className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline">
            Terms of Service
          </Link>
          <Link href="/privacy-policy" className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
        </div>
        <p className="mt-2 text-ui-xs text-pencil">
          Copyright © 2026 Ostracon. All rights reserved.
        </p>
      </footer>
    </main>
  );
}
