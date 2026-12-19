/**
 * The Terms of Service and Privacy Policy, as data: one text for the
 * website's pages (apps/web/src/app/(policies)), GET /api/legal/:doc and the
 * app's own screens (F.37). Change the wording here only, and bump the
 * version in legal.ts when the change is material. The app carries this copy
 * and asks the server for the current one, so an older build still shows the
 * Terms people are asked to accept. Plain data, no dependencies.
 */

import { MIN_AGE } from "./age.ts";
import { PRIVACY_LAST_UPDATED, PRIVACY_VERSION, SUPPORT_EMAIL, TERMS_LAST_UPDATED, TERMS_VERSION } from "./legal.ts";

/** Text, or a link: a site path ("/support") or a mailto: address. */
export type LegalPart = string | { text: string; href: string };

export type LegalBlock =
  | { type: "heading"; text: string }
  | { type: "text"; parts: readonly LegalPart[] }
  | { type: "list"; items: readonly string[] };

export type LegalSection = { title: string; blocks: readonly LegalBlock[] };

export type LegalDocKey = "terms" | "privacy";

export type LegalDoc = {
  doc: LegalDocKey;
  title: string;
  /** YYYY-MM-DD, as in legal.ts. */
  version: string;
  lastUpdated: string;
  sections: readonly LegalSection[];
};

const TERMS: LegalDoc = {
  doc: "terms",
  title: "Terms of Service",
  version: TERMS_VERSION,
  lastUpdated: TERMS_LAST_UPDATED,
  sections: [
    // TODO-RICHARD: these Terms never say who "we" are. Name the legal entity (and ABN) that operates Ostracon, here or in section 13.
    {
      title: "1. Agreement to Terms",
      blocks: [
        { type: "text", parts: ["By accessing or using Ostracon, you agree to be bound by these Terms of Service (\"Terms\"). If you disagree with any part of the terms, you may not access the service."] },
      ],
    },
    {
      title: "2. Account Registration",
      blocks: [
        { type: "list", items: [
          `You must be ${MIN_AGE} years or older to use Ostracon`,
          "You must accept these Terms and our Privacy Policy when you create your account, and again when we make material changes",
          "You must provide accurate and complete information",
          "You are responsible for maintaining account security",
          "One person or entity may not maintain multiple accounts",
          "Account sharing is prohibited",
        ] },
      ],
    },
    {
      title: "3. Content Guidelines",
      blocks: [
        { type: "heading", text: "3.1 Acceptable Content" },
        { type: "list", items: [
          "Text posts",
          "Profile photos (must be SFW)",
          "Comments and responses",
          "Community interactions",
          "Private messages",
        ] },
        { type: "heading", text: "3.2 Prohibited Content" },
        { type: "list", items: [
          "Illegal content",
          "Content promoting violence or criminal activity",
          "Child exploitation material",
          "Hate speech or discrimination",
          "Harassment or bullying",
          "Spam or misleading content",
          "Impersonation of others",
          "Copyright or trademark infringement",
        ] },
        { type: "heading", text: "3.3 NSFW Content" },
        { type: "list", items: [
          "Must be properly tagged",
          "Not allowed in profile pictures",
          "Only viewable by verified adult users",
          "Subject to content moderation",
          "Must comply with all applicable laws",
        ] },
      ],
    },
    {
      title: "4. User Conduct",
      blocks: [
        { type: "text", parts: ["Users must not:"] },
        { type: "list", items: [
          "Violate any laws or regulations",
          "Harass or abuse other users",
          "Post illegal or prohibited content",
          "Attempt to manipulate the platform",
          "Sell or transfer accounts",
          "Use automated systems or bots without permission",
          "Attempt to access private information",
        ] },
      ],
    },
    {
      title: "5. Content Moderation",
      blocks: [
        { type: "text", parts: ["We reserve the right to:"] },
        { type: "list", items: [
          "Remove any content",
          "Suspend or terminate accounts",
          "Issue warnings or strikes",
          "Modify or delete inappropriate content",
          "Report illegal activities to authorities",
        ] },
      ],
    },
    // TODO-RICHARD: "DMCA" is a US law. Decide how you handle copyright complaints (e.g. "send infringement notices to support@ostracon.app") and whether to mention the DMCA at all.
    {
      title: "6. Intellectual Property",
      blocks: [
        { type: "list", items: [
          "You retain rights to your content",
          "You grant us license to display your content",
          "You must respect others' intellectual property rights",
          "DMCA notices will be honored",
        ] },
      ],
    },
    {
      title: "7. Privacy and Communication",
      blocks: [
        { type: "list", items: [
          "Private messaging is available between users",
          "Non-mutual messages require explicit acceptance",
          "Users can control messaging permissions",
          "Privacy settings can be customized",
          "Communication preferences can be modified",
        ] },
      ],
    },
    {
      title: "8. Platform Rules",
      blocks: [
        { type: "heading", text: "8.1 Strike System" },
        { type: "list", items: [
          "Violations result in strikes",
          "Multiple strikes lead to account suspension",
          "Serious violations result in immediate termination",
          "Appeals process is available",
        ] },
        { type: "heading", text: "8.2 Community Guidelines" },
        { type: "list", items: [
          "Respectful communication required",
          "No harassment or bullying",
          "No hate speech",
          "No illegal activities",
          "No spam or manipulation",
        ] },
      ],
    },
    {
      title: "9. Termination",
      blocks: [
        { type: "text", parts: ["We may terminate or suspend your account if you:"] },
        { type: "list", items: [
          "Violate these Terms",
          "Engage in illegal activities",
          "Harass other users",
          "Post prohibited content",
          "Create multiple accounts",
          "Manipulate the platform",
        ] },
      ],
    },
    // TODO-RICHARD: section 10 is a list of headings, not terms. Under the Australian Consumer Law some guarantees can't be excluded, so "no warranties of any kind" needs a carve-out. Have the disclaimer, liability cap and indemnity written or reviewed.
    {
      title: "10. Disclaimers and Limitations",
      blocks: [
        { type: "list", items: [
          "Service provided \"as is\"",
          "No warranties of any kind",
          "Limitation of liability",
          "Indemnification requirements",
        ] },
      ],
    },
    {
      title: "11. Changes to Terms",
      blocks: [
        { type: "list", items: [
          "Terms may be updated periodically",
          "Users will be notified of changes",
          "For material changes, we'll ask you to accept the updated Terms before you continue using Ostracon",
          "30-day notice for material changes",
        ] },
      ],
    },
    // TODO-RICHARD: the old placeholders listed "arbitration agreement" and "class action waiver". Those are US-style clauses and were removed; decide with a lawyer whether you want any dispute resolution clause (e.g. mediation before court), and whether users outside Australia need anything different.
    {
      title: "12. Governing Law",
      blocks: [
        { type: "text", parts: ["These Terms are governed by the laws of Queensland, Australia. You and we submit to the non-exclusive jurisdiction of the courts of Queensland, and the courts that can hear appeals from them."] },
        { type: "text", parts: ["Nothing in these Terms excludes, restricts or modifies any right or remedy you have under the Australian Consumer Law or other laws that can't be excluded."] },
        { type: "text", parts: ["If you have a dispute with us, please contact us first (see section 13) so we can try to resolve it informally."] },
      ],
    },
    // TODO-RICHARD: add a postal address or registered business name here if you want one published (e.g. for legal notices).
    {
      title: "13. Contact Information",
      blocks: [
        { type: "text", parts: ["Questions about these Terms? Email ", { text: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` }, " or use the contact form on our ", { text: "support page", href: "/support" }, "."] },
      ],
    },
  ],
};

const PRIVACY: LegalDoc = {
  doc: "privacy",
  title: "Privacy Policy",
  version: PRIVACY_VERSION,
  lastUpdated: PRIVACY_LAST_UPDATED,
  sections: [
    {
      title: "1. Introduction",
      blocks: [
        { type: "text", parts: ["Welcome to Ostracon. We are committed to protecting your privacy and ensuring transparency in how we handle your data. This Privacy Policy explains our practices regarding the collection, use, and protection of your information."] },
      ],
    },
    {
      title: "2. Information We Collect",
      blocks: [
        { type: "heading", text: "2.1 Information You Provide" },
        { type: "list", items: [
          "Account information (username, email address, password)",
          "Profile information (display name, biography, profile picture)",
          "Date of birth (for age verification and NSFW content access)",
          "Content you post (text posts, comments, photos)",
          "Communications with other users",
          "Settings preferences",
        ] },
        { type: "heading", text: "2.2 Information Automatically Collected" },
        { type: "list", items: [
          "Log data (IP address, browser type, pages visited)",
          "Device information (device type, operating system)",
          "Usage information (interactions, time spent)",
        ] },
        { type: "heading", text: "2.3 Information We Do Not Collect" },
        { type: "list", items: [
          "Credit card information (handled by third-party payment processors)",
          "Precise geolocation data",
          "Biometric data",
          "Health information",
        ] },
      ],
    },
    {
      title: "3. How We Use Your Information",
      blocks: [
        { type: "text", parts: ["We use your information to:"] },
        { type: "list", items: [
          "Provide and maintain the Ostracon service",
          "Process and display your content",
          "Enable communication between users",
          "Enforce our content moderation policies",
          "Send service-related notifications",
          "Protect against abuse and illegal activities",
          "Improve our services",
        ] },
      ],
    },
    {
      title: "4. Information Sharing and Disclosure",
      blocks: [
        { type: "heading", text: "4.1 Information Visible to Other Users" },
        { type: "list", items: [
          "Public posts",
          "Profile information",
          "Interaction with posts (likes, comments)",
        ] },
        { type: "heading", text: "4.2 Information We Do Not Share" },
        { type: "list", items: [
          "We do not sell your personal information to third parties",
          "We do not share your private messages with advertisers",
          "We do not use your data for targeted advertising",
          "We do not track you across other websites",
        ] },
        { type: "heading", text: "4.3 Limited Third-Party Sharing" },
        { type: "text", parts: ["We may share information with:"] },
        { type: "list", items: [
          "Service providers who assist in operating our platform",
          "Law enforcement when required by law",
          "Third parties with your explicit consent",
        ] },
      ],
    },
    {
      title: "5. Data Protection and Security",
      blocks: [
        { type: "list", items: [
          "We employ industry-standard security measures",
          "All data is encrypted in transit and at rest",
          "Regular security audits are performed",
          "Access to user data is strictly limited",
          "We maintain detailed security incident response procedures",
        ] },
      ],
    },
    {
      title: "6. Your Rights and Controls",
      blocks: [
        { type: "text", parts: ["You can:"] },
        { type: "list", items: [
          "Access your personal information",
          "Edit your profile and account information",
          "Delete your account and associated data",
          "Export your data",
          "Control visibility of your content",
          "Manage NSFW content preferences",
          "Control messaging permissions",
          "Opt out of email notifications",
        ] },
      ],
    },
    {
      title: "7. Data Retention",
      blocks: [
        { type: "list", items: [
          "Active account data is retained until account deletion",
          "Deleted accounts are permanently removed within 30 days",
          "Backup data is retained for 90 days maximum",
          "Law enforcement request data is retained as required by law",
        ] },
      ],
    },
    {
      title: "8. Children's Privacy",
      blocks: [
        { type: "list", items: [
          "Ostracon is not intended for users under 21",
          "We do not knowingly collect information from anyone under 21",
          "Accounts of users found to be under 21 will be terminated",
          "We will delete any information collected from users under 21",
        ] },
      ],
    },
    {
      title: "9. Changes to This Policy",
      blocks: [
        { type: "text", parts: ["We will notify users of material changes via email and in-app notifications. Unless noted otherwise, changes become effective 30 days after notification - Continued use after changes constitutes acceptance."] },
      ],
    },
    // TODO-RICHARD: Australian Privacy Principles (APP 1.4) expect the entity's name and contact details, how to complain, and that complaints can go to the OAIC (oaic.gov.au). Add the legal entity name (and ABN) here if the Privacy Act applies to you.
    {
      title: "10. Contact Us",
      blocks: [
        { type: "text", parts: ["For privacy questions or requests, email ", { text: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` }, " or use the contact form on our ", { text: "support page", href: "/support" }, "."] },
      ],
    },
  ],
};

export const LEGAL_DOCS: Readonly<Record<LegalDocKey, LegalDoc>> = { terms: TERMS, privacy: PRIVACY };

/** The website's page for each document. */
export const LEGAL_PATHS: Readonly<Record<LegalDocKey, string>> = { terms: "/terms-of-service", privacy: "/privacy-policy" };

export function isLegalDocKey(value: unknown): value is LegalDocKey {
  return value === "terms" || value === "privacy";
}

/** A document from GET /api/legal/:doc, or null when it isn't one (the app then keeps its own copy). */
export function parseLegalDoc(raw: unknown, doc: LegalDocKey): LegalDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<LegalDoc>;
  if (d.doc !== doc || typeof d.title !== "string" || typeof d.version !== "string" || typeof d.lastUpdated !== "string") return null;
  if (!Array.isArray(d.sections) || d.sections.length === 0) return null;
  const isPart = (p: unknown) =>
    typeof p === "string" ||
    (!!p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" && typeof (p as { href?: unknown }).href === "string");
  const sections: LegalSection[] = [];
  for (const s of d.sections as unknown[]) {
    const section = s as Partial<LegalSection> | null;
    if (!section || typeof section.title !== "string" || !Array.isArray(section.blocks)) return null;
    // A kind of block this build doesn't know would drop words: keep the whole bundled copy instead.
    for (const b of section.blocks as LegalBlock[]) {
      const ok =
        (b?.type === "heading" && typeof b.text === "string") ||
        (b?.type === "text" && Array.isArray(b.parts) && b.parts.every(isPart)) ||
        (b?.type === "list" && Array.isArray(b.items) && b.items.every((i) => typeof i === "string"));
      if (!ok) return null;
    }
    sections.push({ title: section.title, blocks: section.blocks as LegalBlock[] });
  }
  return { doc, title: d.title, version: d.version, lastUpdated: d.lastUpdated, sections };
}
