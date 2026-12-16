import { IconHeart } from "@tabler/icons-react";

/**
 * "· Sensitive" with a small Tabler heart, in a post's (or chapter's) meta
 * line (F.33): the writer marked it sensitive, so it takes support
 * reactions only and can't be reposted.
 */
export function SensitiveMark() {
  return (
    <span title="Support reactions only, and no reposts or quotes">
      {" · "}
      <IconHeart size={13} strokeWidth={1.5} aria-hidden="true" className="-mt-0.5 inline-block" />{" "}
      Sensitive
    </span>
  );
}
