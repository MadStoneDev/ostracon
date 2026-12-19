import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { hasPerk, perkRefusal } from "@/lib/server/entitlements";
import { countSaved, setSaved } from "@/lib/server/saves";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import {
  COLLECTIONS_COPY,
  MAX_COLLECTIONS,
  cleanCollectionName,
  type Collection,
  type CollectionsList,
} from "@ostracon/shared/collections";

/**
 * Collections (Ostracon+, G.1): named folders inside Saved, readable by
 * their owner only (row-level security, migration 035). Every change needs
 * Ostracon+; reading them doesn't, so they stay, read-only, when it ends.
 * Callers check the account and the rate limit. Server only.
 */

type Caller = Pick<WriteContext, "userId" | "supabase">;
type Refusal = WriteFailure & { code?: string };

const NOT_FOUND = () => failure("Collection not found", 404);

/** Yours, oldest first. With `postId`, also which of them it's in. */
export async function listCollections(
  supabase: SupabaseClient,
  userId: string,
  postId?: string | null,
): Promise<CollectionsList & { containing?: string[] }> {
  const [{ data, error }, allowed, holding] = await Promise.all([
    supabase
      .from("saved_collections")
      .select("id, name, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(MAX_COLLECTIONS),
    hasPerk(userId, "collections"),
    postId
      ? supabase.from("saved_collection_items").select("collection_id").eq("user_id", userId).eq("fragment_id", postId)
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (error || holding.error) throw new Error(`collections: ${(error ?? holding.error)!.message}`);
  const collections: Collection[] = await Promise.all(
    ((data ?? []) as { id: string; name: string; created_at: string }[]).map(async (c) => ({
      id: c.id,
      name: c.name,
      count: await countSaved(supabase, userId, c.id),
      createdAt: c.created_at,
    })),
  );
  return {
    collections,
    readOnly: !allowed,
    ...(postId ? { containing: (holding.data ?? []).map((r) => r.collection_id as string) } : {}),
  };
}

/** One of your collections, or null. */
export async function getCollection(
  supabase: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase
    .from("saved_collections")
    .select("id, name")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`collection: ${error.message}`);
  return data as { id: string; name: string } | null;
}

export async function createCollection(
  userId: string,
  rawName: unknown,
): Promise<{ success: true; id: string; name: string } | Refusal> {
  const refused = await perkRefusal(userId, "collections");
  if (refused) return refused;
  const name = cleanCollectionName(rawName);
  if (!name) return failure(COLLECTIONS_COPY.badName, 400);
  const admin = createAdminClient();
  const { count, error: countError } = await admin
    .from("saved_collections")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (countError) {
    console.error("[collections] count:", countError);
    return failure("Couldn't make that collection", 500);
  }
  if ((count ?? 0) >= MAX_COLLECTIONS) return failure(COLLECTIONS_COPY.tooMany, 409);
  const { data, error } = await admin
    .from("saved_collections")
    .insert({ user_id: userId, name })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return failure(COLLECTIONS_COPY.nameTaken, 409);
    console.error("[collections] create:", error);
    return failure("Couldn't make that collection", 500);
  }
  return { success: true, id: data.id as string, name };
}

export async function renameCollection(
  userId: string,
  id: string,
  rawName: unknown,
): Promise<{ success: true; id: string; name: string } | Refusal> {
  const refused = await perkRefusal(userId, "collections");
  if (refused) return refused;
  const name = cleanCollectionName(rawName);
  if (!name) return failure(COLLECTIONS_COPY.badName, 400);
  const { data, error } = await createAdminClient()
    .from("saved_collections")
    .update({ name })
    .eq("id", id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") return failure(COLLECTIONS_COPY.nameTaken, 409);
    console.error("[collections] rename:", error);
    return failure("Couldn't rename that collection", 500);
  }
  return data ? { success: true, id, name } : NOT_FOUND();
}

/** The posts in it stay saved. */
export async function deleteCollection(userId: string, id: string): Promise<{ success: true; deleted: true } | Refusal> {
  const refused = await perkRefusal(userId, "collections");
  if (refused) return refused;
  const { data, error } = await createAdminClient()
    .from("saved_collections")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    console.error("[collections] delete:", error);
    return failure("Couldn't delete that collection", 500);
  }
  return data?.length ? { success: true, deleted: true } : NOT_FOUND();
}

/**
 * Put a post in a collection (saving it first if it isn't saved), or take
 * it out (it stays saved). Both idempotent.
 */
export async function setInCollection(
  caller: Caller,
  id: string,
  postId: string,
  on: boolean,
): Promise<{ success: true; inCollection: boolean } | Refusal> {
  const refused = await perkRefusal(caller.userId, "collections");
  if (refused) return refused;
  const admin = createAdminClient();
  const { data: mine, error: readError } = await admin
    .from("saved_collections")
    .select("id")
    .eq("id", id)
    .eq("user_id", caller.userId)
    .maybeSingle();
  if (readError) {
    console.error("[collections] lookup:", readError);
    return failure("Couldn't change that collection", 500);
  }
  if (!mine) return NOT_FOUND();

  if (!on) {
    const { error } = await admin
      .from("saved_collection_items")
      .delete()
      .eq("collection_id", id)
      .eq("user_id", caller.userId)
      .eq("fragment_id", postId);
    if (error) {
      console.error("[collections] remove post:", error);
      return failure("Couldn't change that collection", 500);
    }
    return { success: true, inCollection: false };
  }
  const saved = await setSaved(caller, postId, true);
  if (!saved.success) return saved;
  const { error } = await admin
    .from("saved_collection_items")
    .insert({ collection_id: id, user_id: caller.userId, fragment_id: postId });
  // Already in it: nothing to do.
  if (error && error.code !== "23505") {
    console.error("[collections] add post:", error);
    return failure("Couldn't change that collection", 500);
  }
  return { success: true, inCollection: true };
}
