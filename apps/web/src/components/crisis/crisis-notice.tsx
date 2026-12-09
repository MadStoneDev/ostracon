"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CrisisResources from "@/components/crisis/crisis-resources";

/**
 * After a post or comment with self-harm language, the author is sent to the
 * post with ?care=post or ?care=comment; this shows them the crisis panel.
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
