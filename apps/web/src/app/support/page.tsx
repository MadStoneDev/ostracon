import React from "react";
import Link from "next/link";
import { IconHeartHandshake } from "@tabler/icons-react";
import ContactForm from "@/components/auth/contact-form";
import { CRISIS_RESOURCES } from "@ostracon/shared/crisis-resources";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";
import { HELP_COPY, HELP_FAQS, HELP_LINKS, type HelpPart } from "@ostracon/shared/help";
import { createClient } from "@/utils/supabase/server";

export const metadata = {
  title: "Support - Ostracon",
  description:
    "Answers to common questions, crisis resources, and how to contact the Ostracon team.",
  // A marketing page: indexed (src/lib/marketing.ts).
  robots: { index: true, follow: true },
};

/** An answer's text and links (packages/shared/src/help.ts, the app's Help screen too). */
function HelpAnswer({ parts }: { parts: readonly HelpPart[] }) {
  return (
    <>
      {parts.map((part, i) =>
        typeof part === "string" ? (
          <React.Fragment key={i}>{part}</React.Fragment>
        ) : (
          <Link key={i} href={part.href} className="font-semibold text-coral-ink underline-offset-2 hover:underline">
            {part.text}
          </Link>
        ),
      )}
    </>
  );
}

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
        <h1 className="font-reading text-5xl font-semibold">{HELP_COPY.title}</h1>
        <h2 className="font-reading text-xl text-pencil">
          {HELP_COPY.intro}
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
                {HELP_COPY.crisisTitle}
              </h3>
              <p className="mt-1 text-ui text-pencil">
                {HELP_COPY.crisisBody}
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
            {HELP_COPY.faqTitle}
          </h3>
          <div className="mt-4 grid gap-2">
            {HELP_FAQS.map((item) => (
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
                <p className="pb-3 text-ui text-pencil">
                  <HelpAnswer parts={item.a} />
                </p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="contact" className="mt-10" id="contact-form">
          <h3 id="contact" className="font-reading text-2xl font-semibold">
            {HELP_COPY.contactTitle}
          </h3>
          <p className="mt-1 text-ui text-pencil">
            {HELP_COPY.contactIntro}{" "}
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
          {HELP_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline">
              {l.text}
            </Link>
          ))}
        </div>
        <p className="mt-2 text-ui-xs text-pencil">
          Copyright © 2026 Ostracon. All rights reserved.
        </p>
      </footer>
    </main>
  );
}
