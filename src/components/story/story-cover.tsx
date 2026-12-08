/**
 * A story's cover: the uploaded image, or a typographic placeholder (the
 * title set on a tinted card, the tint picked from the title so each story
 * keeps its own).
 */

const TINTS = [
  "bg-[#FCE3DE] text-[#7A2E24] dark:bg-[#3A2622] dark:text-[#F4C9C0]",
  "bg-[#DCE9E5] text-[#2F4B45] dark:bg-[#22302C] dark:text-[#C9DDD6]",
  "bg-[#E4E1F0] text-[#3E3866] dark:bg-[#29263A] dark:text-[#C8C2E0]",
  "bg-[#E6ECDC] text-[#3E4A2C] dark:bg-[#2A3023] dark:text-[#CCD8B8]",
  "bg-[#EFE9E1] text-[#3A3632] dark:bg-[#2B2724] dark:text-[#EDE7DF]",
];

function tintFor(title: string): string {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return TINTS[h % TINTS.length];
}

export default function StoryCover({
  title,
  coverUrl,
  author,
  size = "md",
  className = "",
}: {
  title: string;
  coverUrl?: string | null;
  author?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "sm" ? "w-16 h-24" : size === "lg" ? "w-40 h-60 md:w-48 md:h-72" : "w-24 h-36";

  if (coverUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt={`Cover of ${title}`}
        className={`${dims} shrink-0 rounded-xl object-cover border border-neutral-200 dark:border-neutral-800 ${className}`}
      />
    );
  }

  const text = size === "sm" ? "text-[10px]" : size === "lg" ? "text-xl" : "text-sm";
  return (
    <div
      role="img"
      aria-label={`Cover of ${title}`}
      className={`${dims} ${tintFor(title)} shrink-0 rounded-xl p-2.5 flex flex-col justify-between border border-black/5 dark:border-white/5 ${className}`}
    >
      <span className={`font-serif font-semibold leading-tight line-clamp-5 ${text}`}>{title}</span>
      {author && size !== "sm" && (
        <span className="text-[10px] uppercase tracking-wider opacity-70 truncate">{author}</span>
      )}
    </div>
  );
}
