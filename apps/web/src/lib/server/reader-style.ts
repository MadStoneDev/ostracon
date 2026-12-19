import { createAdminClient } from "@/utils/supabase/admin";
import { isSupporter, perkRefusal } from "@/lib/server/entitlements";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import {
  DEFAULT_READER_STYLE,
  isReaderFont,
  isReaderTheme,
  shownReaderStyle,
  type ReaderStyle,
} from "@ostracon/shared/reader-style";

/**
 * The chapter reader's theme and font (Ostracon+, G.1), kept in
 * profile_private. Without Ostracon+ it's the default, whatever is stored.
 * Server only.
 */
export async function readerStyleOf(userId: string | null): Promise<ReaderStyle & { allowed: boolean }> {
  if (!userId || !(await isSupporter(userId))) return { ...DEFAULT_READER_STYLE, allowed: false };
  const { data, error } = await createAdminClient()
    .from("profile_private")
    .select("reader_theme, reader_font")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("[reader-style] read:", error);
  return { ...shownReaderStyle({ theme: data?.reader_theme, font: data?.reader_font }, true), allowed: true };
}

/** Change either or both. Callers check the account and the rate limit. */
export async function saveReaderStyle(
  userId: string,
  input: { theme?: unknown; font?: unknown },
): Promise<({ success: true; allowed: true } & ReaderStyle) | (WriteFailure & { code?: string })> {
  const refused = await perkRefusal(userId, "reader");
  if (refused) return refused;
  if (input.theme === undefined && input.font === undefined) return failure("Send a theme or a font", 400);
  if (input.theme !== undefined && !isReaderTheme(input.theme)) return failure("That isn't one of the themes", 400);
  if (input.font !== undefined && !isReaderFont(input.font)) return failure("That isn't one of the fonts", 400);
  const { error } = await createAdminClient()
    .from("profile_private")
    .upsert(
      {
        user_id: userId,
        ...(input.theme === undefined ? {} : { reader_theme: input.theme }),
        ...(input.font === undefined ? {} : { reader_font: input.font }),
      },
      { onConflict: "user_id" },
    );
  if (error) {
    console.error("[reader-style] save:", error);
    return failure("Couldn't save your reader style", 500);
  }
  const { theme, font } = await readerStyleOf(userId);
  return { success: true, allowed: true, theme, font };
}
