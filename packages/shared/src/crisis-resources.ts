/**
 * The crisis resources panel: shown after a message, post or comment with
 * self-harm language, after a report, and on /support (web) and Help (app).
 * Word for word on both. Import-free for `node --test`; safe in the browser
 * and in React Native.
 */

/** Shown to someone whose message contains self-harm language. */
export const CRISIS_RESOURCES = {
  heading: "You don't have to go through this alone",
  intro:
    "Your message was sent. If you're struggling, people are ready to talk, any time.",
  /** Intros for the other places the panel appears. */
  intros: {
    message:
      "Your message was sent. If you're struggling, people are ready to talk, any time.",
    post:
      "Your post is up. If you're struggling, people are ready to talk, any time.",
    comment:
      "Your comment is up. If you're struggling, people are ready to talk, any time.",
    report:
      "Thanks for telling us. Staff look at these first. If you or they are in danger, people are ready to talk, any time.",
    help:
      "If you're struggling or worried about someone, people are ready to talk, any time. It's free and confidential.",
  },
  links: [
    {
      label: "Lifeline (Australia): call 13 11 14",
      detail: "Free, confidential crisis support, 24 hours a day",
      href: "tel:131114",
    },
    {
      label: "Outside Australia: find a helpline",
      detail: "Free, confidential support in your country",
      href: "https://findahelpline.com",
    },
    {
      label: "In immediate danger? Call 000",
      detail: "Or your local emergency number",
      href: "tel:000",
    },
  ],
} as const;

/** Where the panel is shown; picks the intro. */
export type CrisisContext = keyof typeof CRISIS_RESOURCES.intros;

/**
 * Help lines for young people, shown on the under-21 page (web
 * /age-restricted, the app's age-restricted screen): Kids Helpline first.
 */
export const YOUNG_PEOPLE_HELP_LINES = [
  { name: "Kids Helpline", detail: "Ages 5 to 25, any time, free", phone: "1800 55 1800", tel: "1800551800", web: "https://kidshelpline.com.au" },
  { name: "headspace", detail: "Ages 12 to 25, online and phone support", phone: "1800 650 890", tel: "1800650890", web: "https://headspace.org.au" },
  { name: "Lifeline", detail: "Crisis support, any time", phone: "13 11 14", tel: "131114", web: "https://www.lifeline.org.au" },
  { name: "Emergency", detail: "If you or someone else is in danger", phone: "000", tel: "000", web: null },
] as const;
