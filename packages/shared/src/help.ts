/**
 * Help (the web's /support, the app's Help screen, F.27): the same words and
 * links on both. Answers are text with links in them: a part is a string or
 * `{ text, href }`, where href is a site path ("/privacy-policy"), opened in
 * the app on its own screen, or a mailto:/tel: link. Import-free for
 * `node --test`.
 */

import { MIN_AGE } from "./age.ts";

export type HelpPart = string | { text: string; href: string };

export type HelpFaq = { q: string; a: HelpPart[] };

export const HELP_COPY = {
  title: "Support",
  intro: "Answers, help when you need it, and a way to reach us.",
  crisisTitle: "Need to talk to someone now?",
  crisisBody:
    "If you're struggling or worried about someone, these services are free, confidential and available any time. Our team can't provide crisis support.",
  faqTitle: "Common questions",
  contactTitle: "Contact us",
  contactIntro: "Send us a message and we'll reply by email, or write to",
  contactSent: "Thanks. We've got your message and will reply by email.",
  terms: "Terms of Service",
  privacy: "Privacy Policy",
} as const;

export const HELP_FAQS: readonly HelpFaq[] = [
  {
    q: "I can't sign in. What should I do?",
    a: [
      "Ostracon signs you in with a link or code sent to your email; there's no password. Check your spam folder, and use the newest email: each one works once and expires after an hour. If you set up two-factor authentication and lost your authenticator, contact us from the email address on your account.",
    ],
  },
  {
    q: `Why do I need to be ${MIN_AGE}?`,
    a: [
      `Ostracon is for adults ${MIN_AGE} and over, and we ask for your date of birth when you create your account. It can't be changed later. If a moderator asks you to verify your age, reply from your signup email or use the form below with "Age Verification" as the reason.`,
    ],
  },
  {
    q: "How do I report a post, a person or a message?",
    a: [
      "Use the Report option on the post, profile or message (on a message, long-press it or tap the ⋮ next to it). Reports go to our moderators. If someone is in immediate danger, call 000 (or your local emergency number) first.",
    ],
  },
  {
    q: "How do I stop someone contacting me?",
    a: [
      "Block them from their profile: they can't message you or add you to a group. In Settings you can also choose who may message you: everyone, people you follow, or no one. Unless you choose nobody, people you follow can message you without a request. If you choose everyone, messages from people you don't follow arrive as requests you can accept or decline.",
    ],
  },
  {
    q: "A moderator removed my content or suspended my account. Can I appeal?",
    a: [
      'Yes. Where a decision about your content offers an appeal, follow its link. Otherwise, or for an account suspension, contact us with "Account Issues" as the reason and tell us your username.',
    ],
  },
  {
    q: "How do I download or delete my data?",
    a: [
      "Go to Settings, then your account section. You can download a copy of your data, or delete your account and everything in it. Deleting can't be undone. Our ",
      { text: "Privacy Policy", href: "/privacy-policy" },
      " explains what we keep and why.",
    ],
  },
  {
    q: "How do I keep my account secure?",
    a: [
      "Turn on two-factor authentication in Settings → Security, and set a PIN to lock the app on shared devices.",
    ],
  },
];

/** The footer links, in order. */
export const HELP_LINKS = [
  { text: HELP_COPY.terms, href: "/terms-of-service" },
  { text: HELP_COPY.privacy, href: "/privacy-policy" },
] as const;

/** An answer as plain text (screen readers, tests). */
export function helpAnswerText(parts: readonly HelpPart[]): string {
  return parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
}
