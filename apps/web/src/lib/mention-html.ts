import { splitMentions } from "@ostracon/shared/mentions";

/**
 * Turn @handles in sanitised post or comment HTML into profile links
 * (`<a class="mention" href="/profile/handle">`), coral-ink in the renderer.
 * Runs after sanitising (the sanitiser drops href), only on text between
 * tags, and never inside a link, code or pre. Handles are 3 to 30 letters,
 * numbers or underscores (packages/shared/src/mentions.ts), so nothing else
 * can get into the markup. Import-free apart from the shared rules.
 */
export function linkMentions(html: string): string {
  if (!html || !html.includes("@")) return html;
  const parts = html.split(/(<[^>]*>)/);
  let skip = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith("<")) {
      const m = /^<(\/?)(a|code|pre)\b/i.exec(part);
      if (m) skip = Math.max(0, skip + (m[1] ? -1 : 1));
      continue;
    }
    if (skip > 0 || !part.includes("@")) continue;
    parts[i] = splitMentions(part)
      .map((s) =>
        s.type === "mention"
          ? `<a class="mention" href="/profile/${s.username}" data-mention="${s.username}">@${s.username}</a>`
          : s.text,
      )
      .join("");
  }
  return parts.join("");
}
