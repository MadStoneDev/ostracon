"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CrisisResources from "@/components/crisis/crisis-resources";

/**
 * After a comment with self-harm language, the author is sent to the post
 * with ?care=comment; this shows them the crisis panel. Posts ask before
 * they go up instead (F.33, ConfirmSensitiveSheet); ?care=post still works
 * for old links.
 */
function Notice() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const care = params.get("care");
  if (dismissed || (care !== "post" && care !== "comment")) return null;

  return (
    <CrisisResources
      context={care}
      className="mb-4"
      onDismiss={() => {
        setDismissed(true);
        router.replace(pathname, { scroll: false });
      }}
    />
  );
}

export default function CrisisNotice() {
  return (
    <Suspense fallback={null}>
      <Notice />
    </Suspense>
  );
}
