import React from "react";
import Link from "next/link";
import { LINK_ONLY_NOTE, MEMBERS_ONLY_NOTE, VISIBILITY_OPTIONS } from "@ostracon/shared/post-rules";


/** A marketing page: indexed (src/lib/marketing.ts). */
export const metadata = {
  title: "About Ostracon",
  description: "What Ostracon is, who it is for, and how it looks after people.",
  robots: { index: true, follow: true },
};

export default function InfoPage() {
  return (
    <main
      className={`relative flex-grow flex flex-col h-full bg-paper text-ink`}
    >
      {/* Main Content */}
      <div
        className={`mt-4 flex-grow px-[25px] grid grid-cols-1 items-center max-w-md lg:max-w-xl`}
      >
        <h1 className={`text-4xl font-reading font-semibold mb-4`}>What is Ostracon?</h1>
        <p className={`mb-8`}>
          <strong>Your platform for authentic expression</strong>
        </p>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>Our Vision</h2>
          <p className={`mb-4`}>
            Ostracon is a text-based social platform designed to create a safe
            space for genuine self-expression. In ancient Greece, an "ostracon"
            was a pottery shard used for voting and messages—a simple yet
            powerful medium for expression. Our platform embodies this spirit,
            providing a canvas for your thoughts, stories, and ideas in their
            most authentic form.
          </p>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            What Makes Us Different
          </h2>

          <h3 className={`text-lg font-reading font-medium mb-3`}>Text-First Approach</h3>
          <p className={`mb-4`}>
            In a world of fleeting visual content, Ostracon celebrates the
            written word. We believe thoughtful text creates deeper connections
            and more meaningful interactions. Here, your words take center
            stage.
          </p>

          <h3 className={`text-lg font-reading font-medium mb-3`}>
            Fragment-Based Communication
          </h3>
          <p className={`mb-4`}>
            On Ostracon, you share "fragments"—pieces of your thoughts,
            experiences, and creativity. These fragments can be short or long,
            polished or raw. They're authentic pieces of who you are and what
            you think.
          </p>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            Express Yourself Through Fragments
          </h2>
          <p className={`mb-4`}>Share a variety of content such as:</p>
          <ul className={`list-disc ml-6 mb-4`}>
            <li className={`mb-2`}>Personal stories and experiences</li>
            <li className={`mb-2`}>Creative writing and poetry</li>
            <li className={`mb-2`}>Honest thoughts and reflections</li>
            <li className={`mb-2`}>
              Rants and vents in a supportive environment
            </li>
            <li className={`mb-2`}>Ideas and thought experiments</li>
            <li className={`mb-2`}>Daily observations and musings</li>
          </ul>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            A Safe Space for Authentic Expression
          </h2>
          <p className={`mb-4`}>At Ostracon, we prioritize:</p>
          <ul className={`list-disc ml-6 mb-4`}>
            <li className={`mb-2`}>
              Psychological safety for vulnerable expression
            </li>
            <li className={`mb-2`}>Protection from harassment and judgment</li>
            <li className={`mb-2`}>
              Content moderation that preserves authentic voices
            </li>
            <li className={`mb-2`}>
              Community standards that encourage respectful interaction
            </li>
            <li className={`mb-2`}>A clear choice of who can read each post</li>
          </ul>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            Building Meaningful Connections
          </h2>
          <p className={`mb-4`}>Ostracon helps you:</p>
          <ul className={`list-disc ml-6 mb-4`}>
            <li className={`mb-2`}>
              Find like-minded individuals who appreciate your perspective
            </li>
            <li className={`mb-2`}>
              Engage in deeper, more thoughtful conversations
            </li>
            <li className={`mb-2`}>Discover new ideas and viewpoints</li>
            <li className={`mb-2`}>
              Form connections based on authentic expression
            </li>
            <li className={`mb-2`}>
              Grow as a writer and thinker through community feedback
            </li>
          </ul>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            Our Community Principles
          </h2>
          <ul className={`list-disc ml-6 mb-4`}>
            <li className={`mb-2`}>Authenticity over perfection</li>
            <li className={`mb-2`}>Respect for diverse perspectives</li>
            <li className={`mb-2`}>
              Thoughtful engagement over quick reactions
            </li>
            <li className={`mb-2`}>Support for vulnerability and honesty</li>
            <li className={`mb-2`}>Saying plainly who can read what</li>
          </ul>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>Who Can Read Your Posts</h2>
          <p className={`mb-4`}>{MEMBERS_ONLY_NOTE}</p>
          <ul className={`list-disc ml-6 mb-4`}>
            {VISIBILITY_OPTIONS.map((o) => (
              <li key={o.value} className={`mb-2`}>
                <strong>{o.label}:</strong> {o.detail.toLowerCase()}.
                {o.value === "ghost" && ` ${LINK_ONLY_NOTE}`}
              </li>
            ))}
          </ul>
          <p className={`mb-4`}>
            You can post anonymously when a post is Public or Link only. Only you and our staff can see it&apos;s
            yours.
          </p>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            Getting Started
          </h2>
          <p className={`mb-4`}>Join Ostracon in three simple steps:</p>
          <ul className={`list-disc ml-6 mb-4`}>
            <li className={`mb-2`}>Create your account</li>
            <li className={`mb-2`}>Customize your profile</li>
            <li className={`mb-2`}>Share your first fragment</li>
          </ul>
          <p className={`mb-4`}>
            Begin your journey of authentic expression today and connect with a
            community that values your voice.
          </p>
        </section>

        <section className={`mb-8`}>
          <h2 className={`mb-4 text-xl font-reading font-semibold`}>
            Ready to Join?
          </h2>
          <p className={`mb-4`}>
            Become part of a growing community of writers, thinkers, and
            authentic voices. Start sharing your fragments and discover the
            power of text-based connection.
          </p>
          <div className={`flex gap-4 mt-6`}>
            <Link
              href={`/auth`}
              className={`press inline-flex h-11 items-center justify-center rounded-pill bg-coral px-6 text-ui-lg font-medium text-on-coral transition-colors duration-200 ease-out hover:bg-coral/90`}
            >
              Give Me Access!
            </Link>
          </div>
        </section>
      </div>

      <footer
        className={`px-[25px] py-3 flex flex-col justify-center items-start h-fit`}
      >
        <p className={`text-ui-xs text-pencil`}>
          Copyright © 2025 Ostracon. All rights reserved.
        </p>
        <div className={`flex gap-4 text-ui-xs`}>
          <Link href={`/privacy-policy`} className={`inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline`}>
            Privacy Policy
          </Link>
          <Link href={`/terms-of-service`} className={`inline-flex min-h-tap items-center font-semibold text-coral-ink underline-offset-2 hover:underline`}>
            Terms of Service
          </Link>
        </div>
      </footer>
    </main>
  );
}
