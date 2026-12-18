import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  MUTED_WORDS_MAX,
  cleanMutedWord,
  muteExpiry,
  mutedWordError,
  type MuteDuration,
  type MutedWord,
} from "@ostracon/shared/muted-words";

/**
 * Muted words (packages/shared/src/muted-words.ts, migration 023). Read as
 * the user; written with the service role (migration 034), only the caller's
 * own list. The matching is in the database. Shared by the web's settings page
 * and the JSON API (GET/POST /api/muted-words, DELETE /api/muted-words/:id).
 * Server only.
 */

type Row = { id: string; phrase: string; expires_at: string | null; created_at: string };

function toWord(r: Row): MutedWord {
  return { id: r.id, phrase: r.phrase, expiresAt: r.expires_at, createdAt: r.created_at };
}

type Failure = { success: false; error: string; status: number };

/** The words in force, newest first. Expired ones are cleared out. */
export async function listMutedWords(supabase: SupabaseClient, userId: string): Promise<MutedWord[]> {
  const now = new Date().toISOString();
  // Tidy up what's run out (best effort; they no longer match anyway).
  await createAdminClient().from("muted_words").delete().eq("user_id", userId).lte("expires_at", now);
  const { data, error } = await supabase
    .from("muted_words")
    .select("id, phrase, expires_at, created_at")
    .eq("user_id", userId)
    .or(`expires_at.is.null,expires_at.gt.${now}`)
    .order("created_at", { ascending: false })
    .limit(MUTED_WORDS_MAX);
  if (error) {
    console.error("[muted-words] list:", error);
    throw new Error("Couldn't load your muted words");
  }
  return ((data ?? []) as Row[]).map(toWord);
}

/**
 * Mute a word or phrase. Muting the same words again (any case or
 * punctuation) replaces the old one, so a new duration takes over.
 */
export async function addMutedWord(
  supabase: SupabaseClient,
  userId: string,
  rawPhrase: string,
  duration: MuteDuration,
): Promise<{ success: true; word: MutedWord } | Failure> {
  const invalid = mutedWordError(rawPhrase);
  if (invalid) return { success: false, error: invalid, status: 400 };
  const phrase = cleanMutedWord(rawPhrase);
  const expiresAt = muteExpiry(duration)?.toISOString() ?? null;

  const insert = () =>
    createAdminClient()
      .from("muted_words")
      .insert({ user_id: userId, phrase, expires_at: expiresAt })
      .select("id, phrase, expires_at, created_at")
      .single();

  let { data, error } = await insert();
  if (error?.code === "23505") {
    // Same words already muted: replace (the table takes no updates).
    const { data: normalized } = await supabase.rpc("muted_text_normalize", { p_text: phrase });
    if (typeof normalized === "string") {
      await createAdminClient().from("muted_words").delete().eq("user_id", userId).eq("normalized", normalized);
      ({ data, error } = await insert());
    }
  }
  if (error) {
    if (error.code === "23514") {
      const tooMany = /200/.test(error.message ?? "");
      return {
        success: false,
        error: tooMany ? `You can mute up to ${MUTED_WORDS_MAX} words.` : "Use at least one letter or number.",
        status: tooMany ? 409 : 400,
      };
    }
    console.error("[muted-words] add:", error);
    return { success: false, error: "Couldn't mute that. Try again.", status: 500 };
  }
  return { success: true, word: toWord(data as Row) };
}

export async function removeMutedWord(
  supabase: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ success: true } | Failure> {
  const { error } = await createAdminClient().from("muted_words").delete().eq("user_id", userId).eq("id", id);
  if (error) {
    console.error("[muted-words] remove:", error);
    return { success: false, error: "Couldn't unmute that. Try again.", status: 500 };
  }
  return { success: true };
}

/**
 * Which of these posts the reader's muted words hide (read as the reader).
 * Fails open: if the check fails the posts show.
 */
export async function mutedPostIds(supabase: SupabaseClient, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data, error } = await supabase.rpc("fragments_with_muted_words", { p_ids: ids });
  if (error) {
    console.error("[muted-words] check posts:", error);
    return new Set();
  }
  return new Set(((data ?? []) as unknown[]).map(rowId).filter(Boolean));
}

/** Does this user's muted words hide this comment or post? For pushes (service role). */
export async function mutedFor(userId: string, fragmentId: string | null, commentId: string | null): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("muted_word_hit_for", {
    p_user: userId,
    p_fragment_id: fragmentId,
    p_comment_id: commentId,
  });
  if (error) {
    console.error("[muted-words] check for push:", error);
    return false;
  }
  return data === true;
}

/** A SETOF uuid row: the bare value, or { <function name>: value }. */
function rowId(row: unknown): string {
  if (typeof row === "string") return row;
  const values = row && typeof row === "object" ? Object.values(row as Record<string, unknown>) : [];
  return typeof values[0] === "string" ? values[0] : "";
}
