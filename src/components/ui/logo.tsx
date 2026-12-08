import Image from "next/image";

import { cn } from "@/lib/utils";

/** The Ostracon mark (the one thing kept from the old design) and wordmark. */
export function Logo({ size = 30, wordmark = true, className }: { size?: number; wordmark?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-ink", className)}>
      <Image src="/ostracon-symbol.svg" alt="" width={size} height={size} priority aria-hidden="true" />
      {wordmark && <span className="font-reading text-[1.3125rem] font-semibold leading-none tracking-[-0.01em]">Ostracon</span>}
    </span>
  );
}
