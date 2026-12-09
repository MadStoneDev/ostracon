// Copied from the web app (apps/web/src/lib/unread-counts.ts). Keep in step with it.
/**
 * Unread conversations from conversation_participants rows joined to their
 * conversation's last_message_at. Shared by the nav badges
 * (useUnreadCounts) and the account switcher's counts for other accounts.
 * Import-free for `node --test`.
 */
export type ParticipantRow = {
  last_read_at: string | null;
  /** A to-one join: typed as an array by supabase-js, returned as the row. */
  conversations: unknown;
};

export function countUnreadConversations(rows: ParticipantRow[] | null | undefined): number {
  let unread = 0;
  for (const p of rows ?? []) {
    const raw = p.conversations;
    const conv = (Array.isArray(raw) ? raw[0] : raw) as { last_message_at?: string | null } | null | undefined;
    if (
      conv?.last_message_at &&
      (!p.last_read_at || new Date(conv.last_message_at) > new Date(p.last_read_at))
    ) {
      unread++;
    }
  }
  return unread;
}

/** The switcher's number: unread notifications plus unread conversations. */
export function switcherUnread(counts: { notifications: number; messages: number }): number {
  return Math.max(0, counts.notifications) + Math.max(0, counts.messages);
}
