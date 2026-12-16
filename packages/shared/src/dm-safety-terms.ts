/**
 * DM safety word lists and block explanations (the crisis resources are in
 * crisis-resources.ts). The lists are checked on the server only
 * (apps/web/src/lib/messages/dm-safety.ts); the app never imports this file.
 *
 * This is the one place to edit them. Every direct message is checked before
 * it is sent:
 *
 *   slurs, threats  -> BLOCKED. Not sent; the sender sees BLOCK_EXPLANATIONS.
 *   selfHarm        -> DELIVERED, flagged to /admin/reports at top priority,
 *                      and the sender is shown CRISIS_RESOURCES.
 *   anything else   -> delivered as before (the general text moderation can
 *                      still flag it for review).
 *
 * How matching works (apps/web/src/lib/messages/dm-safety.ts), so you don't need regex:
 *   - Write terms in plain lowercase. Case, accents, apostrophes ("i'll" is
 *     the same as "ill"), punctuation and common look-alike characters
 *     (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s) are ignored.
 *   - Whole words only: "spic" does not match "conspicuous".
 *   - Stretched letters still match: "kiiill" matches "kill".
 *   - Words in a phrase may be run together or spaced: "kill yourself" also
 *     matches "killyourself".
 *   - Slurs also match a plural ending ("s" or "es").
 *   - notAfterNumber: those self-harm terms don't count straight after a
 *     number ("10 kms" and "10kms" are distances, "kms" alone isn't).
 *   - Threats are built from four lists: every intent + action + target
 *     combination ("im going to" + "stab" + "you"), plus the fixed phrases.
 *
 * These are starter lists: review them for your community. False positives
 * on the block lists stop a message (the sender can rephrase); on the
 * self-harm list they only add an /admin item and show the sender the
 * resources.
 */

export const DM_SAFETY_TERMS = {
  /** Blocked. */
  slurs: [
    // Racial and ethnic
    "nigger",
    "chink",
    "gook",
    "spic",
    "kike",
    "wetback",
    "raghead",
    "towelhead",
    "jigaboo",
    "porch monkey",
    "paki",
    "abo",
    "boong",
    "gyppo",
    // Homophobic and transphobic
    "faggot",
    "tranny",
  ],

  /** Blocked. */
  threats: {
    /** Fixed phrases, matched anywhere in the message. */
    phrases: [
      "kill yourself",
      "kill urself",
      "kill your self",
      "kys",
      "go die",
      "hope you die",
      "you deserve to die",
      "i know where you live",
      "slit your throat",
      "put a bullet in your head",
    ],
    /** Combined as: intent + action + target. */
    intents: [
      "i will",
      "ill",
      "im going to",
      "i am going to",
      "im gonna",
      "i am gonna",
      "imma",
      "ima",
      "i want to",
      "i wanna",
      "im about to",
    ],
    actions: ["kill", "murder", "stab", "shoot", "strangle", "rape", "hurt"],
    targets: ["you", "u", "ya", "yall", "your family", "your kids"],
  },

  /** Delivered, flagged at top priority, sender shown crisis resources. */
  selfHarm: [
    "kill myself",
    "killing myself",
    "end my life",
    "ending my life",
    "take my own life",
    "taking my own life",
    "want to die",
    "wanna die",
    "suicidal",
    "commit suicide",
    "suicide note",
    "thinking about suicide",
    "cut myself",
    "cutting myself",
    "hurt myself",
    "hurting myself",
    "self harm",
    "selfharm",
    "overdose",
    "better off dead",
    "no reason to live",
    "dont want to live",
    "do not want to live",
    "dont want to be alive",
    "dont want to be here anymore",
    "end it all",
    "kms",
    "unalive",
    "unaliving",
    "unalive myself",
    "wish i was dead",
    "wish i were dead",
    "dont want to wake up",
    "cant go on",
    "sewerslide",
  ],

  /**
   * Self-harm terms that don't count straight after a number, spaced or not
   * ("10 kms", "10kms" are distances).
   */
  notAfterNumber: ["kms"],
} as const;

/** What the sender sees when a message is blocked. */
export const BLOCK_EXPLANATIONS = {
  threat:
    "Your message wasn't sent because it reads as a threat of violence. Threats aren't allowed in messages, even as a joke. You can change it and try again.",
  slur:
    "Your message wasn't sent because it contains a slur. You can change it and try again.",
} as const;

/** The crisis panel lives in its own module so the app can show it without
 * shipping the word lists (crisis-resources.ts). */
export { CRISIS_RESOURCES, type CrisisContext } from "./crisis-resources.ts";
