/**
 * Crisis resources, word for word from the web's CRISIS_RESOURCES
 * (ostracon/src/lib/messages/dm-safety-terms.ts). The term lists themselves
 * stay on the server: the API answers showCrisisResources: true.
 */
export const CRISIS_RESOURCES = {
  heading: "You don't have to go through this alone",
  intros: {
    message: "Your message was sent. If you're struggling, people are ready to talk, any time.",
    post: "Your post is up. If you're struggling, people are ready to talk, any time.",
    comment: "Your comment is up. If you're struggling, people are ready to talk, any time.",
    report: "Thanks for telling us. Staff look at these first. If you or they are in danger, people are ready to talk, any time.",
    help: "If you're struggling or worried about someone, people are ready to talk, any time. It's free and confidential.",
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

export type CrisisContext = keyof typeof CRISIS_RESOURCES.intros;
