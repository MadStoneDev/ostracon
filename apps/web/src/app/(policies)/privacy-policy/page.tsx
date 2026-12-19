import { LegalDocument } from "@/components/legal/legal-document";
import { LEGAL_DOCS } from "@ostracon/shared/legal-docs";

/** A marketing page: indexed (src/lib/marketing.ts). */
export const metadata = {
  title: "Privacy Policy | Ostracon",
  description: "How Ostracon collects, uses and protects your information.",
  robots: { index: true, follow: true },
};

/** The words are shared with the app: packages/shared/src/legal-docs.ts. */
export default function PrivacyPolicy() {
  return <LegalDocument doc={LEGAL_DOCS.privacy} />;
}
