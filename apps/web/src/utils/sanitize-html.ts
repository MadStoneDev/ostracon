import DOMPurify from "isomorphic-dompurify";

/**
 * Sanitise post and comment HTML. Used when a post or comment is saved
 * (fragment-actions.ts, comment-actions.ts) and again when it is rendered
 * (html-content-renderer.tsx), so content written before this existed, or
 * written straight to the database, is cleaned too. isomorphic-dompurify uses
 * the browser's DOM on the client and jsdom on the server.
 *
 * Only what the editor produces survives: its tags, and the class attribute
 * with its own theme class names (src/lib/editor-theme.ts). style, href, id,
 * event handlers and every other attribute are dropped, so a post can't
 * restyle or cover the page. data-spoiler is added by the renderer itself.
 */
export const POST_HTML_ALLOWED_TAGS = [
  "p", "strong", "em", "b", "i", "s", "code", "br", "a", "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "h5", "h6", "span", "pre", "blockquote",
];

export const POST_HTML_ALLOWED_ATTR = ["class", "data-spoiler"];

/**
 * Class names allowed in post HTML: the editor theme's (keep in step with
 * src/lib/editor-theme.ts; sanitize-html.test.mjs checks) and the spoiler
 * classes the renderer adds.
 */
export const POST_HTML_ALLOWED_CLASSES: ReadonlySet<string> = new Set([
  "font-bold",
  "font-italic",
  "line-through",
  "font-mono",
  "bg-gray-100",
  "dark:bg-gray-800",
  "px-1",
  "py-0.5",
  "rounded",
  "spoiler",
  "revealed",
]);

// The hook filters class names only while sanitizePostHtml runs, so other
// DOMPurify users (if any) are unaffected; sanitize() is synchronous. The
// state lives on globalThis so a module reload (dev) reuses the one hook.
type HookState = { active: boolean };
const STATE_KEY = Symbol.for("ostracon.sanitizePostHtml");
const globalState = globalThis as unknown as Record<symbol, HookState | undefined>;
const hookState: HookState =
  globalState[STATE_KEY] ??
  (() => {
    const state: HookState = { active: false };
    globalState[STATE_KEY] = state;
    DOMPurify.addHook("uponSanitizeAttribute", (_node, data) => {
      if (!state.active || data.attrName !== "class") return;
      const kept = data.attrValue
        .split(/\s+/)
        .filter((name) => POST_HTML_ALLOWED_CLASSES.has(name));
      if (kept.length === 0) {
        data.keepAttr = false;
      } else {
        data.attrValue = kept.join(" ");
      }
    });
    return state;
  })();

export function sanitizePostHtml(html: string): string {
  hookState.active = true;
  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: POST_HTML_ALLOWED_TAGS,
      ALLOWED_ATTR: POST_HTML_ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
    });
  } finally {
    hookState.active = false;
  }
}
