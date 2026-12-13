/**
 * The Lexical theme for the post and comment editor. Its class names are the
 * only ones post HTML may carry (see src/utils/sanitize-html.ts, whose test
 * checks the two agree). Import-free so `node --test` can load it.
 */
export const POST_EDITOR_THEME = {
  text: {
    bold: "font-bold",
    italic: "font-italic",
    strikethrough: "line-through",
    code: "font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded",
  },
} as const;
