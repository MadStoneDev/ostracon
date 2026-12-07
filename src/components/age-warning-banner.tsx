import { IconAlertTriangle } from "@tabler/icons-react";
import Link from "next/link";

interface Props {
  reason?: string | null;
  issuedAt?: string | null;
}

export default function AgeWarningBanner({ reason, issuedAt }: Props) {
  return (
    <div className="sticky top-0 z-30 bg-amber-500 text-white text-sm shadow-md">
      <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-start gap-3">
        <IconAlertTriangle size={18} className="flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="font-semibold">
            Age verification required
          </div>
          <p className="text-xs opacity-90 mt-0.5">
            A moderator flagged your account as possibly being under 21.
            {reason ? ` Reason: ${reason}.` : ""} Reply from your signup email
            with ID to confirm your age. Unresolved warnings after review may
            lead to suspension.
          </p>
          {issuedAt && (
            <p className="text-[10px] opacity-70 mt-0.5">
              Issued {new Date(issuedAt).toLocaleDateString()}
            </p>
          )}
          <Link
            href="/support?reason=age#contact-form"
            className="inline-block mt-1 text-xs font-bold underline hover:no-underline"
          >
            Contact support →
          </Link>
        </div>
      </div>
    </div>
  );
}
