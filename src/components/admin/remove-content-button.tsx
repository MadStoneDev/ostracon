"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconTrash } from "@tabler/icons-react";
import { removeContent } from "@/actions/admin-actions";
import { toast } from "@/hooks/use-toast";

/** Remove one post or comment from a list (user view). Audited. */
export default function RemoveContentButton({
  type,
  id,
}: {
  type: "post" | "comment" | "message";
  id: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const reason = prompt(`Remove this ${type}? Reason (for the audit log):`);
        if (reason === null) return;
        start(async () => {
          const res = await removeContent({ type, id }, { reason });
          if (res.success) {
            toast({ title: "Removed" });
            router.refresh();
          } else {
            toast({ title: res.error || "Failed", variant: "destructive" });
          }
        });
      }}
      className="press flex min-h-tap min-w-tap items-center justify-center gap-1.5 rounded-pill border border-coral-ink/60 bg-sheet px-3.5 text-ui-sm font-semibold text-coral-ink hover:bg-paper disabled:opacity-50"
    >
      <IconTrash size={16} stroke={1.5} aria-hidden="true" /> Remove
    </button>
  );
}
