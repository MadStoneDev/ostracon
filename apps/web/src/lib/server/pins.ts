import { createAdminClient } from "@/utils/supabase/admin";
import { isSupporter } from "@/lib/server/entitlements";
import { PLUS_REQUIRED_MESSAGES } from "@/lib/entitlements";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { MAX_PINNED_POSTS, PIN_COPY } from "@ostracon/shared/plus-perks";

/**
 * Pinned posts (Ostracon+, G.1): up to 3 of your own public posts at the
 * top of your profile. pin_post() (migration 035) checks all of it again in
 * one step, and a post that stops being public is unpinned there. They show
 * only while you're a supporter. Callers check the account and the rate
 * limit. Server only.
 */
export async function setPinned(
  userId: string,
  postId: string,
  on: boolean,
): Promise<{ success: true; pinned: boolean } | (WriteFailure & { code?: string })> {
  const admin = createAdminClient();
  if (!on) {
    // Fine without Ostracon+.
    const { error } = await admin.from("pinned_posts").delete().eq("user_id", userId).eq("fragment_id", postId);
    if (error) {
      console.error("[pins] unpin:", error);
      return failure("Couldn't unpin that post", 500);
    }
    return { success: true, pinned: false };
  }
  const { data, error } = await admin.rpc("pin_post", { p_user_id: userId, p_fragment_id: postId });
  if (error) {
    console.error("[pins] pin:", error);
    return failure("Couldn't pin that post", 500);
  }
  switch (data as string) {
    case "pinned":
      return { success: true, pinned: true };
    case "full":
      return { ...failure(PIN_COPY.full, 409), code: "pins_full" };
    case "plus_required":
      return { ...failure(PLUS_REQUIRED_MESSAGES.pins, 403), code: "plus_required" };
    default:
      return failure(PIN_COPY.notAllowed, 403);
  }
}

/**
 * The ids of someone's pinned posts, last pinned first; none once their
 * Ostracon+ has ended. Read the posts themselves as the viewer.
 */
export async function pinnedPostIds(userId: string): Promise<string[]> {
  if (!(await isSupporter(userId))) return [];
  const { data, error } = await createAdminClient()
    .from("pinned_posts")
    .select("fragment_id")
    .eq("user_id", userId)
    .order("pinned_at", { ascending: false })
    .limit(MAX_PINNED_POSTS);
  if (error) {
    console.error("[pins] list:", error);
    return [];
  }
  return (data ?? []).map((r) => r.fragment_id as string);
}
