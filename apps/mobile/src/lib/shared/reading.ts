// Copied from the web app (ostracon/src/utils/reading.ts). Keep in step with it.
const WORDS_PER_MINUTE = 220;

export function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function wordCount(content: string): number {
  const text = stripHtml(content);
  if (!text) return 0;
  return text.split(/\s+/).length;
}

export function readingTimeMinutes(content: string): number {
  const words = wordCount(content);
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function formatReadingTime(content: string): string {
  const mins = readingTimeMinutes(content);
  if (mins === 0) return "";
  return `${mins} min read`;
}
