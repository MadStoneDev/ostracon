// Copied from the web app (apps/web/src/utils/plain-text.ts). Keep in step with it.
/**
 * Plain text typed into a reply box, made safe to store as post HTML: the
 * comment renderer reads HTML (with whitespace kept), so escape the three
 * characters that would otherwise start markup or entities.
 * Import-free for `node --test`.
 */
export function plainTextToHtml(text: string): string {
  return text
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
