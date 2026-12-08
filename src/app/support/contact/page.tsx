import React from "react";
import Link from "next/link";
import ContactForm from "@/components/auth/contact-form";

export const metadata = {
  title: "Contact Us - Ostracon",
  description:
    "Get in touch with the Ostracon team and let us know how we can help.",
};

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <main
      className={`flex-grow flex flex-col h-full bg-paper text-ink`}
    >
      <section className={`flex-grow px-[25px] grid grid-cols-1 items-center`}>
        <article>
          <h1 className={`font-reading text-5xl font-semibold`}>Contact Us</h1>
          <h2 className={`font-reading text-xl text-pencil`}>
            We'd love to hear from you! Please fill out the form below and we'll
            get back to you as soon as possible.
          </h2>

          <ContactForm defaultReason={reason} />

          <p className={`mt-6 max-w-sm text-ui`}>
            Looking for answers or crisis support?{" "}
            <Link href={`/support`} className={`inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline`}>
              Visit our support page.
            </Link>
          </p>
        </article>
      </section>

      {/* Footer */}
      <footer
        className={`px-[25px] pb-4 flex flex-col justify-center items-start h-fit`}
      >
        <section className={`mt-5`}>
          <p className={`text-ui-xs text-pencil`}>
            Copyright © 2026 Ostracon. All rights reserved.
          </p>
        </section>
      </footer>
    </main>
  );
}
