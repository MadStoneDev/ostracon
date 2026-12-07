import DOMPurify from "isomorphic-dompurify";

/**
 * Sanitise post and comment HTML for display. isomorphic-dompurify uses the
 * browser's DOM on the client and jsdom on the server, so server-rendered
 * HTML is cleaned too (plain dompurify can't sanitise without a DOM).
 */
export const POST_HTML_ALLOWED_TAGS = [
  "p", "strong", "em", "code", "br", "a", "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "h5", "h6", "span", "pre", "blockquote",
];

export const POST_HTML_ALLOWED_ATTR = [
  "href", "target", "rel", "class", "style", "data-spoiler",
];

export function sanitizePostHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: POST_HTML_ALLOWED_TAGS,
    ALLOWED_ATTR: POST_HTML_ALLOWED_ATTR,
  });
}
