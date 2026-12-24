/**
 * Wording for the settings, sign-in, profile setup and system screens, word
 * for word on the web and in the app (docs/design/screens: Settings,
 * SignIn, Setup, System). Import-free: plain data and pure helpers.
 */

// ---------------------------------------------------------------------------
// Settings home (Settings.dc.html)

export type AllowMessages = "everyone" | "followers" | "none";

/** "Who can message me", in this order on both. */
export const WHO_CAN_MESSAGE: readonly { value: AllowMessages; label: string }[] = [
  { value: "everyone", label: "Everyone" },
  { value: "followers", label: "People I follow" },
  { value: "none", label: "No one" },
];

export function whoCanMessageLabel(value: AllowMessages): string {
  return WHO_CAN_MESSAGE.find((o) => o.value === value)?.label ?? "People I follow";
}

/**
 * Under "Who can message me": unless it's No one, people you follow skip
 * the request step (the database accepts their chat at once, migration
 * 003); with "Everyone", anyone else's first message waits as a request.
 */
export const WHO_CAN_MESSAGE_HINT =
  "Unless you choose No one, people you follow can message you without a request. With Everyone, other people's messages arrive as requests.";

/**
 * Under "Photos and reactions for mutuals only" (F.34; the setting key is
 * still `make_profile_private`, migration 030): exactly what it hides,
 * checked from a mutual, a follower and a stranger
 * (supabase/tests/profile_privacy.test.sql). Only people you follow back
 * see your photos and Reacted tab; followers you don't follow back don't.
 */
export const PRIVATE_PROFILE_HINT = "Only people you follow back can see your photos and the posts you've reacted to.";

export const SETTINGS = {
  title: "Settings",
  help: { title: "Need help now?", detail: "Lifeline 13 11 14 · Emergency 000" },
  appearance: {
    title: "Appearance",
    automatic: "Automatic",
    day: "Day",
    night: "Night",
    hint: "Day is paper, night is lamplight. Automatic follows your device.",
  },
  privacy: "Privacy & content",
  whoCanMessage: "Who can message me",
  nsfw: {
    label: "Show NSFW posts",
    hint: "For adults 21 and over. The website and the app share this setting.",
    hintNeedsDob: "Add your date of birth (Display name & profile) first.",
    // Turning it on asks first, on the website and in the app (G.2); turning it off never does.
    confirmTitle: "Show NSFW posts?",
    confirmBody:
      "You'll see posts, stories and communities marked NSFW, including adult content, on the website and in the app. You can turn this off at any time.",
    confirm: "Show NSFW posts",
    cancel: "Cancel",
  },
  blurNsfw: "Blur NSFW posts until tapped",
  openCws: { label: "Open content warnings automatically", hint: "Posts with a CW start expanded." },
  privateProfile: "Photos and reactions for mutuals only",
  privateProfileHint: PRIVATE_PROFILE_HINT,
  whoCanMessageHint: WHO_CAN_MESSAGE_HINT,
  tags: "Blocked & muted tags",
  mutedWords: "Muted words",
  people: "Blocked & muted people",
  account: "Account",
  profile: "Display name & profile",
  notifications: "Notifications",
  security: "Security · 2FA & PIN lock",
  accounts: "Signed-in accounts",
  data: "Your data",
  download: "Download my data",
  deleteAccount: "Delete account",
  signedInAs: (username: string) => `Signed in as @${username}`,
} as const;

/** "On" / "Off" for a setting shown as a value. */
export function onOff(on: boolean): string {
  return on ? "On" : "Off";
}

export type SaveState = "idle" | "saving" | "saved" | "error";

/** Settings that save as you change them: the line under the section. */
export function saveStatusText(status: SaveState): string {
  if (status === "saving") return "Saving…";
  if (status === "saved") return "Saved";
  if (status === "error") return "Couldn't save. Check your connection and try again.";
  return "";
}

// ---------------------------------------------------------------------------
// Notifications

export type PushKey = "messages" | "replies" | "reactions" | "follows" | "stories" | "priority_reports";

export const PUSH_SWITCHES: readonly { key: PushKey; label: string; staffOnly?: boolean }[] = [
  { key: "messages", label: "Messages and message requests" },
  { key: "replies", label: "Replies to my posts" },
  { key: "reactions", label: "Reactions to my posts" },
  { key: "follows", label: "New followers" },
  { key: "stories", label: "New chapters in stories I follow" },
  { key: "priority_reports", label: "Top-priority reports (staff)", staffOnly: true },
];

export const NOTIFICATIONS = {
  pushTitle: "Send me a push for",
  pushFooter: "Bursts are grouped, at most one a minute. Muted conversations never send pushes.",
  emailTitle: "Email",
  digest: "Email digest",
} as const;

export type EmailDigest = "never" | "daily" | "weekly";

export const EMAIL_DIGEST_OPTIONS: readonly { value: EmailDigest; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
];

// ---------------------------------------------------------------------------
// Blocked & muted people

export const PEOPLE_LISTS = {
  blocked: {
    title: "Blocked",
    empty: "You haven't blocked anyone.",
    footer: "Blocked people can't message you or see your posts, and you won't see theirs.",
    action: "Unblock",
    done: (name: string) => `Unblocked ${name}`,
  },
  muted: {
    title: "Muted",
    empty: "You haven't muted anyone.",
    footer: "You won't see posts from muted people. They aren't told.",
    action: "Unmute",
    done: (name: string) => `Unmuted ${name}`,
  },
  failed: "Couldn't do that. Try again.",
} as const;

/** "Blocked · 2" */
export function peopleSectionTitle(title: string, count: number): string {
  return `${title} · ${count}`;
}

// ---------------------------------------------------------------------------
// Security

export const TWO_STEP = {
  name: "Two-step sign-in",
  on: "On. You'll enter a code from your authenticator app when you sign in.",
  off: "Add a code from an authenticator app when you sign in.",
  codeHint: "Enter the 6-digit code from your authenticator app.",
  turnOn: "Turn on",
  turnOff: "Turn off",
  turnedOn: "Two-step sign-in is on",
  turnedOff: "Two-step sign-in is off",
  turnOffTitle: "Turn off two-step sign-in?",
  verify: "Continue",
  signOut: "Sign out",
  // Setting up (F.34: the same steps on the website and in the app).
  scan: "Scan this QR code with your authenticator app (Google Authenticator, Authy, 1Password and others), or copy the key below into it.",
  secretLabel: "Setup key",
  copySecret: "Copy key",
  copied: "Key copied",
  setupCode: "Then enter the 6-digit code it shows.",
  confirmSetup: "Turn on",
  cancelSetup: "Cancel setup",
  startFailed: "Couldn't start setting up two-step sign-in. Try again.",
  // Turning off: a current code first, so a phone left unlocked can't do it.
  turnOffCode: "Enter a current code from your authenticator app to turn off two-step sign-in. You'll only need the code we email you to sign in.",
  badCode: "That code didn't work. Check your authenticator app and try again.",
  codeNeeded: "Enter the 6-digit code from your authenticator app.",
  offFailed: "Couldn't turn off two-step sign-in. Try again.",
} as const;

/**
 * The SVG text of the QR code Supabase returns from `mfa.enroll` (a
 * `data:image/svg+xml` URI, its SVG raw or percent-encoded), for drawing it
 * with react-native-svg. Null when it isn't an SVG data URI.
 */
export function qrSvgFromDataUri(uri: string): string | null {
  const match = /^data:image\/svg\+xml(;[^,]*)?,/i.exec(uri);
  if (!match) return null;
  const body = uri.slice(match[0].length);
  if (/;base64/i.test(match[1] ?? "")) return null;
  let svg = body;
  if (!body.trimStart().startsWith("<")) {
    try {
      svg = decodeURIComponent(body);
    } catch {
      return null;
    }
  }
  return svg.trimStart().startsWith("<svg") || svg.trimStart().startsWith("<?xml") ? svg : null;
}

export const SIGN_OUT_EVERYWHERE = {
  section: "Sessions",
  label: "Sign out everywhere",
  hint: (handle: string) => `Every device signed in to ${handle}`,
  footer:
    "Lost a phone, or signed in on a computer that isn't yours? This signs you out there too. You'll need to sign in again on this device.",
  title: "Sign out everywhere?",
  body: (handle: string, othersStay: boolean, where: "browser" | "phone") =>
    `${handle} will be signed out on every device, this one included, and push notifications to them will stop.` +
    (othersStay ? ` Your other accounts on this ${where} stay signed in.` : ""),
  confirm: "Sign out everywhere",
  failed: "Couldn't sign out everywhere. Please try again.",
} as const;

// ---------------------------------------------------------------------------
// Signed-in accounts

export const ACCOUNTS = {
  add: "Add another account",
  current: "Current account",
  /** The switcher and Settings › Signed-in accounts when no more fit. */
  full: (max: number, where: "browser" | "phone") => `You're signed in to ${max} accounts, the most for one ${where}.`,
  count: (n: number, max: number) => `${n} of ${max} accounts.`,
  signOutAll: "Sign out of all accounts",
  signOutAllTitle: "Sign out of all accounts?",
  signOutAllBody: (n: number, where: "browser" | "phone") => `You'll be signed out of all ${n} accounts on this ${where}.`,
  signOutAllConfirm: "Sign out of all",
} as const;

/** "Sign out of @handle" when there's more than one account, else "Sign out". */
export function signOutLabel(username: string | null | undefined, multiple: boolean): string {
  return multiple && username ? `Sign out of @${username}` : "Sign out";
}

// ---------------------------------------------------------------------------
// Delete account (messages keep their text with the sender set to null:
// messages_sender_id_fkey is ON DELETE SET NULL; posts, comments, reactions
// and stories cascade).

export const DELETE_ACCOUNT = {
  row: "Delete account",
  title: "Delete your account?",
  body: (username: string) =>
    `This can't be undone. Deleting @${username} removes your profile, posts, stories, comments and reactions, and signs you out everywhere. Messages you sent stay in other people's conversations, shown as from a deleted account.`,
  communities: "If you own a community, hand it over or delete it first.",
  confirmLabel: (username: string) => `Type ${username} to confirm`,
  button: "Delete forever",
  cancel: "Cancel",
  failed: "Delete failed",
} as const;

// ---------------------------------------------------------------------------
// Sign in (SignIn.dc.html)

export const CODE_LENGTH = 6;

/**
 * How long a code (and the email's link) works, in words: the page and the
 * email both say it. Match the project's Auth "Email OTP expiration" (3600s).
 */
export const CODE_EXPIRY_WORDS = "1 hour";

/** Seconds before "Resend code" works again. */
export const RESEND_COOLDOWN_SECONDS = 30;

/** Digits only, at most six: what a typed or pasted code becomes. */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export const SIGN_IN = {
  title: "Welcome in.",
  addTitle: "Add an account.",
  codeTitle: "Check your email.",
  intro: "No passwords. Enter your email and we'll send a code. New here? The same code creates your account.",
  emailLabel: "Email",
  emailPlaceholder: "you@example.com",
  send: "Email me a code",
  sending: "Sending…",
  codeLabel: "6-digit code",
  codePlaceholder: "000000",
  continue: "Continue",
  verifying: "Signing in…",
  differentEmail: "Use a different email",
  resend: "Resend code",
  resendIn: (seconds: number) => `Resend code in ${seconds}s`,
  resent: "We sent a new code. The old one no longer works.",
  spam: "Didn't get it? Check your spam folder, then resend.",
  stillSignedIn: "Still signed in as",
  addUpTo: (max: number) => `Add another account (up to ${max}).`,
  full: (max: number, where: "browser" | "phone") =>
    `You're signed in to ${max} accounts on this ${where}, the most there can be. Sign out of one to add another.`,
  legal: {
    adults: (minAge: number) => `Ostracon is for adults ${minAge} and over. By continuing you agree to the`,
    terms: "Terms",
    and: "and",
    privacy: "Privacy Policy",
    trouble: "Trouble signing in?",
  },
} as const;

/** "We sent a 6-digit code to sal@example.com. It expires in 1 hour." */
export function codeSentText(email: string): string {
  return `We sent a ${CODE_LENGTH}-digit code to ${email}. It expires in ${CODE_EXPIRY_WORDS}.`;
}

// ---------------------------------------------------------------------------
// Profile setup (Setup.dc.html)

export const SETUP = {
  title: "Make it yours.",
  intro: "You can post anonymously any time. Your username is how people find you otherwise.",
  username: "Username",
  displayName: "Display name",
  displayNameNote: (max: number) => `(optional, up to ${max} characters)`,
  displayNameHint: "Shown next to your @handle; never on anonymous posts.",
  dob: "Date of birth",
  dobNote: "(private, can't be changed later)",
  dobHint: "Never on your profile. Only you and Ostracon staff can see it.",
  bio: "Bio",
  bioNote: "(optional)",
  bioPlaceholder: "A line about you",
  agree: {
    before: (minAge: number) => `I'm ${minAge} or older and I accept the`,
    terms: "Terms",
    and: "and",
    privacy: "Privacy Policy",
  },
  continue: "Continue",
  saving: "Setting up…",
  wrongEmail: "Signed in with the wrong email?",
} as const;

// ---------------------------------------------------------------------------
// System pages (System.dc.html)

export const LOCK = {
  title: "Welcome back.",
  intro: "Enter your PIN to open Ostracon.",
  forgot: "Forgot PIN? Sign in again",
} as const;

export const RESTRICTED = {
  suspended: {
    title: "Your account is paused.",
    more: (hasEnd: boolean) =>
      hasEnd
        ? "While it's paused you can't post, comment or message. It lifts by itself when the time is up."
        : "While it's paused you can't post, comment or message.",
  },
  banned: {
    title: "Your account has been banned.",
    more: "You can no longer use Ostracon. If you think we got this wrong, you can appeal.",
  },
  deactivated: { title: "Your account is deactivated.", body: "Contact support if you'd like it back." },
  noEnd: "until a moderator lifts it",
  appeal: "Appeal this decision",
  support: "Contact support",
  signOut: "Sign out",
  noteLabel: "Moderator's note:",
  helpLine: "Need to talk to someone now? Lifeline 13 11 14 · Emergency 000",
} as const;

/**
 * GET /api/account/restriction: why your account is restricted (the app's
 * suspended page, as the web's /error page).
 */
export type AccountRestriction = {
  status: "active" | "suspended" | "banned" | "deactivated";
  /** When a suspension ends; null for none (or until a moderator lifts it). */
  until: string | null;
  /** The rule broken, as the moderator picked it. */
  rule: string | null;
  /** The moderator's note. */
  note: string | null;
  since: string | null;
};

/** "for breaking a rule: <rule>" after "A moderator suspended @x until …". */
export function restrictionRuleText(rule: string | null | undefined): string {
  return rule ? ` for breaking a rule: ${rule}` : "";
}

export const AGE_RESTRICTED = {
  title: (minAge: number) => `Ostracon is for adults ${minAge} and over.`,
  body: "Based on the date of birth you gave, you can't use Ostracon yet. If that's a mistake, contact support.",
  help: "Need someone to talk to now?",
  support: "Contact support",
  signOut: "Sign out",
} as const;

export const TERMS_UPDATE = {
  title: "We've updated our Terms",
  accept: "Accept and continue",
  saving: "Saving…",
  signOut: "Sign out",
} as const;
