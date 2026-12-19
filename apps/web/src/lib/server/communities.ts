import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushScheduledUnpublished } from "@/lib/push/events";
import { r2PublicBases } from "@/lib/r2-url";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import { isOwnProfileImageUpload } from "@ostracon/shared/message-rules";
import {
  canManageCommunity,
  checkCommunityFields,
  cleanCommunityRules,
  communityNameProblem,
} from "@ostracon/shared/community-admin";

/**
 * Starting and editing a community (F.28): POST /api/communities and PATCH
 * /api/communities/:name, which the website's forms and the app call. The
 * text is checked with the shared rules
 * (packages/shared/src/community-admin.ts); the avatar and banner must be
 * images the caller uploaded through POST /api/upload (checked there before
 * they were stored), and only the server writes them (migration 027).
 * Server only.
 */

export type CommunityCaller = { userId: string; supabase: SupabaseClient };

export type CommunityRow = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_nsfw: boolean | null;
  rules: unknown;
  join_type: string | null;
  post_permission: string | null;
  category: string | null;
  member_count: number | null;
  created_by: string | null;
  created_at: string | null;
};

export const COMMUNITY_SELECT =
  "id, name, display_name, description, avatar_url, cover_url, is_nsfw, rules, join_type, post_permission, category, member_count, created_by, created_at";

/** The community and the caller's place in it, or null if they can't see it. */
export type CommunityAccess = {
  community: CommunityRow;
  role: string | null;
  isOwner: boolean;
  manages: boolean;
};

export async function communityAccess(ctx: CommunityCaller, name: unknown): Promise<CommunityAccess | null> {
  if (typeof name !== "string" || !name || name.length > 60) return null;
  // As the caller: NSFW communities stay hidden where they should (migration 015).
  const { data: community } = await ctx.supabase.from("communities").select(COMMUNITY_SELECT).eq("name", name).maybeSingle();
  if (!community) return null;
  const c = community as CommunityRow;
  const { data: member } = await ctx.supabase
    .from("community_members")
    .select("role")
    .eq("community_id", c.id)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const role = (member as { role?: string } | null)?.role ?? null;
  const isOwner = c.created_by === ctx.userId;
  return { community: c, role, isOwner, manages: canManageCommunity({ viewerId: ctx.userId, role, ownerId: c.created_by }) };
}

/** The caller runs this community (owner, admin or moderator), or the failure to send. */
export async function managedCommunity(ctx: CommunityCaller, name: unknown): Promise<CommunityAccess | WriteFailure> {
  const access = await communityAccess(ctx, name);
  if (!access) return failure("Community not found", 404);
  if (!access.manages) return failure("Only this community's moderators can do that", 403);
  return access;
}

/**
 * An avatar or banner: the caller's own upload (avatars or covers), the one
 * already set (unchanged), or empty to clear.
 */
function checkedImage(
  userId: string,
  raw: unknown,
  label: "Avatar" | "Banner",
  current: string | null,
): { ok: true; value: string | null } | { ok: false; failure: WriteFailure } {
  if (raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, failure: failure(`${label} must be a URL`, 400) };
  if (current && raw === current) return { ok: true, value: raw };
  if (!isOwnProfileImageUpload(raw, r2PublicBases(), userId)) {
    return { ok: false, failure: failure(`${label} must be an image you uploaded`, 400) };
  }
  return { ok: true, value: raw };
}

export type CreateCommunityInput = {
  name?: unknown;
  displayName?: unknown;
  description?: unknown;
  category?: unknown;
  joinType?: unknown;
  rules?: unknown;
  avatarUrl?: unknown;
  coverUrl?: unknown;
};

export async function createCommunity(
  ctx: CommunityCaller,
  input: CreateCommunityInput,
): Promise<{ success: true; community: CommunityRow } | WriteFailure> {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const nameProblem = communityNameProblem(name);
  if (nameProblem) return failure(nameProblem, 400);

  const checked = checkCommunityFields({
    displayName: input.displayName ?? "",
    description: input.description ?? null,
    category: input.category ?? null,
    joinType: input.joinType ?? "open",
  });
  if (!checked.ok) return failure(checked.problem, 400);
  const f = checked.fields;

  let rules: { title: string; description: string }[] = [];
  if (input.rules !== undefined && input.rules !== null) {
    const cleaned = cleanCommunityRules(input.rules);
    if (!cleaned.ok) return failure(cleaned.problem, 400);
    rules = cleaned.rules;
  }
  const avatar = checkedImage(ctx.userId, input.avatarUrl ?? null, "Avatar", null);
  if (!avatar.ok) return avatar.failure;
  const cover = checkedImage(ctx.userId, input.coverUrl ?? null, "Banner", null);
  if (!cover.ok) return cover.failure;

  const admin = createAdminClient();
  const { data: existing } = await admin.from("communities").select("id").eq("name", name).maybeSingle();
  if (existing) return failure("A community with this name already exists", 409);

  const { data: created, error } = await createAdminClient()
    .from("communities")
    .insert({
      name,
      display_name: f.displayName,
      description: f.description ?? null,
      category: f.category ?? null,
      join_type: f.joinType ?? "open",
      rules,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error || !created) {
    if (error?.code === "23505") return failure("A community with this name already exists", 409);
    console.error("[communities] create failed:", error);
    return failure("Failed to create community", 500);
  }
  const id = (created as { id: string }).id;

  const { error: memberError } = await createAdminClient()
    .from("community_members")
    .insert({ community_id: id, user_id: ctx.userId, role: "admin" });
  if (memberError) console.error("[communities] adding the owner failed:", memberError);

  if (avatar.value || cover.value) {
    const { error: imageError } = await admin
      .from("communities")
      .update({ avatar_url: avatar.value, cover_url: cover.value })
      .eq("id", id);
    if (imageError) console.error("[communities] saving images failed:", imageError);
  }

  const { data: row } = await admin.from("communities").select(COMMUNITY_SELECT).eq("id", id).single();
  return { success: true, community: row as CommunityRow };
}

/** PATCH /api/communities/:name (snake_case, as the website has always sent). */
export type UpdateCommunityInput = {
  display_name?: unknown;
  description?: unknown;
  is_nsfw?: unknown;
  rules?: unknown;
  join_type?: unknown;
  post_permission?: unknown;
  category?: unknown;
  avatar_url?: unknown;
  cover_url?: unknown;
};

export async function updateCommunity(
  ctx: CommunityCaller,
  name: unknown,
  input: UpdateCommunityInput,
): Promise<{ success: true; community: CommunityRow } | WriteFailure> {
  const access = await managedCommunity(ctx, name);
  if ("success" in access) return access;
  const current = access.community;

  const checked = checkCommunityFields({
    displayName: input.display_name,
    description: input.description,
    category: input.category,
    joinType: input.join_type,
    postPermission: input.post_permission,
  });
  if (!checked.ok) return failure(checked.problem, 400);
  const f = checked.fields;

  const update: Record<string, unknown> = {};
  if (f.displayName !== undefined) update.display_name = f.displayName;
  if (f.description !== undefined) update.description = f.description;
  if (f.category !== undefined) update.category = f.category;
  if (f.joinType !== undefined) update.join_type = f.joinType;
  if (f.postPermission !== undefined) update.post_permission = f.postPermission;
  if (input.is_nsfw !== undefined) {
    if (typeof input.is_nsfw !== "boolean") return failure("is_nsfw must be true or false", 400);
    update.is_nsfw = input.is_nsfw;
  }
  if (input.rules !== undefined) {
    const cleaned = cleanCommunityRules(input.rules);
    if (!cleaned.ok) return failure(cleaned.problem, 400);
    update.rules = cleaned.rules;
  }
  if (input.avatar_url !== undefined) {
    const image = checkedImage(ctx.userId, input.avatar_url, "Avatar", current.avatar_url);
    if (!image.ok) return image.failure;
    update.avatar_url = image.value;
  }
  if (input.cover_url !== undefined) {
    const image = checkedImage(ctx.userId, input.cover_url, "Banner", current.cover_url);
    if (!image.ok) return image.failure;
    update.cover_url = image.value;
  }
  if (Object.keys(update).length === 0) return failure("No fields to update", 400);

  // Checked above (owners, admins and moderators); the service role writes,
  // so moderators can save too (RLS lets only admins update communities).
  const { data, error } = await createAdminClient()
    .from("communities")
    .update(update)
    .eq("id", current.id)
    .select(COMMUNITY_SELECT)
    .single();
  if (error || !data) {
    console.error("[communities] update failed:", error);
    return failure("Failed to update community", 500);
  }
  return { success: true, community: data as CommunityRow };
}

/**
 * Deletes a community (its members and requests go with it). What's
 * scheduled in it goes back to drafts and the writers get a notification, in
 * the same transaction (a trigger, migration 035); the pushes are sent here.
 * Callers check who's asking.
 */
export async function deleteCommunity(communityId: string): Promise<{ success: true } | WriteFailure> {
  const admin = createAdminClient();
  const { data: scheduled, error: readError } = await admin
    .from("fragments")
    .select("id, user_id")
    .eq("community_id", communityId)
    .not("scheduled_for", "is", null)
    .is("deleted_at", null);
  // Only the pushes depend on it.
  if (readError) console.error("[communities] scheduled posts:", readError);

  const { error } = await admin.from("communities").delete().eq("id", communityId);
  if (error) {
    console.error("[communities] delete:", error);
    return failure("Failed to delete community", 500);
  }
  after(async () => {
    for (const post of (scheduled ?? []) as { id: string; user_id: string }[]) {
      await pushScheduledUnpublished(post.user_id, post.id, "community_deleted");
    }
  });
  return { success: true };
}
