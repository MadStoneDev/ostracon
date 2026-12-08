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
      className="flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] px-3 rounded-lg text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
    >
      <IconTrash size={14} /> Remove
    </button>
  );
}
