/**
 * Laying out a conversation (Conversation.dc.html): day dividers, runs of
 * messages from one sender (avatar and name once per run), and the bits of
 * sending that don't need a device. Pure.
 */

export type ChatMessage = {
  id: string;
  sender_id: string | null;
  created_at: string;
  is_deleted?: boolean | null;
};

export type ChatRow<T extends ChatMessage> =
  | { kind: "day"; id: string; label: string }
  | { kind: "message"; id: string; message: T; mine: boolean; firstOfRun: boolean; lastOfRun: boolean };

export const RUN_GAP_MS = 5 * 60 * 1000;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Yesterday", "Monday", "3 Dec", "3 Dec 2025". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return DAYS[d.getDay()];
  return d.getFullYear() === now.getFullYear() ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Messages (oldest first) as rows with day dividers and run edges. */
export function chatRows<T extends ChatMessage>(messages: readonly T[], viewerId: string, now: Date = new Date()): ChatRow<T>[] {
  const rows: ChatRow<T>[] = [];
  let lastDay: number | null = null;
  messages.forEach((m, i) => {
    const d = new Date(m.created_at);
    const day = startOfDay(d);
    if (day !== lastDay) {
      rows.push({ kind: "day", id: `day-${day}`, label: dayLabel(m.created_at, now) });
      lastDay = day;
    }
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const joins = (a: T | undefined, b: T | undefined) =>
      !!a &&
      !!b &&
      a.sender_id === b.sender_id &&
      startOfDay(new Date(a.created_at)) === startOfDay(new Date(b.created_at)) &&
      Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) <= RUN_GAP_MS;
    rows.push({
      kind: "message",
      id: m.id,
      message: m,
      mine: m.sender_id === viewerId,
      firstOfRun: !joins(prev, m),
      lastOfRun: !joins(m, next),
    });
  });
  return rows;
}

/** Older page merged in front, without duplicates, oldest first. */
export function mergeOlder<T extends ChatMessage>(older: readonly T[], current: readonly T[]): T[] {
  const seen = new Set(current.map((m) => m.id));
  return [...older.filter((m) => !seen.has(m.id)), ...current].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
}

/** A Realtime insert or our own send: added once. */
export function addMessage<T extends ChatMessage>(list: readonly T[], m: T): T[] {
  return list.some((x) => x.id === m.id) ? [...list] : [...list, m];
}

/** "0:07", "1:32". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Voice messages are short: the web records up to 2 minutes. */
export const MAX_VOICE_MS = 120_000;

/** Upload file names: one extension per kind, as the web sends them. */
export function uploadName(kind: "image" | "voice", mime: string | null | undefined): { name: string; type: string } {
  if (kind === "voice") return { name: "voice.m4a", type: "audio/mp4" };
  const type = mime && /^image\/(jpeg|png|webp|gif|heic)$/.test(mime) ? mime : "image/jpeg";
  const ext = type.split("/")[1].replace("jpeg", "jpg");
  return { name: `photo.${ext}`, type };
}
