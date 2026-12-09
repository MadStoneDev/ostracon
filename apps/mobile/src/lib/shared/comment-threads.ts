// Copied from the web app (apps/web/src/lib/comment-threads.ts). Keep in step with it.
/**
 * Comment replies go one level deep (migration 011): replies sit under
 * their top-level comment, oldest first; top-level comments keep the order
 * they came in. A reply whose comment is gone (or older data nested deeper)
 * sits under its nearest top-level ancestor, or on its own if it has none.
 * Import-free for `node --test`; safe in the browser.
 */

export type ThreadableComment = {
  id: string;
  parent_id?: string | null;
  created_at: string | null;
};

export type CommentThread<T extends ThreadableComment> = { comment: T; replies: T[] };

export function threadComments<T extends ThreadableComment>(comments: T[]): CommentThread<T>[] {
  const byId = new Map(comments.map((c) => [c.id, c]));

  const rootOf = (c: T): T => {
    let current = c;
    const seen = new Set<string>([c.id]);
    while (current.parent_id && byId.has(current.parent_id) && !seen.has(current.parent_id)) {
      current = byId.get(current.parent_id)!;
      seen.add(current.id);
    }
    return current;
  };

  const threads = new Map<string, CommentThread<T>>();
  const order: string[] = [];
  for (const c of comments) {
    const root = rootOf(c);
    if (root.id === c.id) {
      if (!threads.has(c.id)) {
        threads.set(c.id, { comment: c, replies: [] });
        order.push(c.id);
      } else {
        threads.get(c.id)!.comment = c;
      }
    }
  }
  for (const c of comments) {
    const root = rootOf(c);
    if (root.id !== c.id) threads.get(root.id)?.replies.push(c);
  }
  const time = (c: ThreadableComment) => (c.created_at ? Date.parse(c.created_at) || 0 : 0);
  for (const t of threads.values()) t.replies.sort((a, b) => time(a) - time(b));
  return order.map((id) => threads.get(id)!);
}

/** Total comments including replies. */
export function commentTotal<T extends ThreadableComment>(threads: CommentThread<T>[]): number {
  return threads.reduce((n, t) => n + 1 + t.replies.length, 0);
}
