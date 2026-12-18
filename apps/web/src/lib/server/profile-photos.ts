import { rpcAs } from "@/lib/server/act-as";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { deleteFromR2, generateFileKey, uploadToR2 } from "@/lib/r2";
import { moderateProfilePhoto } from "@/utils/sightengine";
import { logImageModeration } from "@/utils/image-moderation-log";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import {
  IMAGE_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  normaliseAltText,
  sniffImageType,
  uploadErrorText,
  uploadExtension,
} from "@ostracon/shared/uploads";
import {
  MAX_PROFILE_PHOTOS,
  PROFILE_PHOTOS_COPY,
  isPhotoOrder,
  profilePhotoRefusal,
  type ProfilePhoto,
  type ProfilePhotoRule,
} from "@ostracon/shared/profile-photos";

/**
 * Profile photos (F.25, migration 024): up to six per person, shown under
 * the bio. Reads go through the viewer's client, so row-level security
 * decides who sees them (blocks, suspended accounts, private profiles).
 * New photos are checked by Sightengine with the profile photo policy
 * (src/utils/sightengine.ts › moderateProfilePhoto) before anything is
 * stored, then written with the service role (users can't insert rows).
 * Alt text, order and deleting go through the owner's client. Used by
 * /api/me/photos and /api/users/:id/photos. Server only.
 */

const BUCKET = "ostracon-images" as const;
const PREFIX = "profile-photos";

type PhotoRow = {
  id: string;
  photo_url: string;
  alt_text: string | null;
  display_order: number | null;
  created_at: string | null;
};

const COLUMNS = "id, photo_url, alt_text, display_order, created_at";

function toPhoto(row: PhotoRow, index: number): ProfilePhoto {
  return {
    id: row.id,
    url: row.photo_url,
    alt: row.alt_text ?? null,
    position: index,
    createdAt: row.created_at ?? new Date(0).toISOString(),
  };
}

/** Someone's photos in order, as the viewer may see them (none if they may not). */
export async function listProfilePhotos(supabase: SupabaseClient, userId: string): Promise<ProfilePhoto[]> {
  const { data, error } = await supabase
    .from("profile_photos")
    .select(COLUMNS)
    .eq("user_id", userId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(MAX_PROFILE_PHOTOS);
  if (error) throw new Error(`profile photos: ${error.message}`);
  return ((data ?? []) as PhotoRow[]).map(toPhoto);
}

export type AddPhotoResult =
  | { success: true; photo: ProfilePhoto; photos: ProfilePhoto[] }
  | (WriteFailure & { code?: string; rules?: ProfilePhotoRule[] });

/**
 * Check and add a photo for `userId`. Refusals carry a `code`: too_large,
 * wrong_type, limit, rejected (with `rules`, and a message naming them),
 * unchecked or storage.
 */
export async function addProfilePhoto(
  supabase: SupabaseClient,
  userId: string,
  file: { bytes: Uint8Array; size: number },
  altRaw: unknown,
): Promise<AddPhotoResult> {
  const alt = normaliseAltText(altRaw);
  if (!alt.ok) return { ...failure(alt.error, 400), code: "bad_request" };
  if (file.size > MAX_UPLOAD_BYTES) return { ...failure(uploadErrorText("too_large", "photo"), 413), code: "too_large" };
  if (file.size === 0) return { ...failure("The file is empty", 400), code: "bad_request" };

  const type = sniffImageType(file.bytes);
  if (!type || !(IMAGE_UPLOAD_TYPES as readonly string[]).includes(type)) {
    return { ...failure(uploadErrorText("wrong_type", "photo"), 415), code: "wrong_type" };
  }

  const admin = createAdminClient();
  const { data: existing, error: countError } = await admin
    .from("profile_photos")
    .select("id, display_order")
    .eq("user_id", userId);
  if (countError) {
    console.error("[profile photos] count failed:", countError);
    return failure("Something went wrong. Please try again.", 500);
  }
  const rows = (existing ?? []) as { id: string; display_order: number | null }[];
  if (rows.length >= MAX_PROFILE_PHOTOS) {
    return { ...failure(PROFILE_PHOTOS_COPY.limit(MAX_PROFILE_PHOTOS), 409), code: "limit" };
  }

  const ext = uploadExtension(type);
  const key = generateFileKey(userId, `photo.${ext}`, PREFIX);
  const check = await moderateProfilePhoto(file.bytes, `photo.${ext}`, type);
  if (check.unchecked) return { ...failure(uploadErrorText("unchecked", "photo"), 503), code: "unchecked" };
  if (check.rules.length > 0) {
    // Not stored. Logged for moderators (there's no image URL).
    await logImageModeration({
      image_url: `rejected:${PREFIX}:${key}`,
      uploaded_by: userId,
      reason: `Profile photo rejected: ${check.rules.join(", ")}`,
      risk_level: check.riskLevel,
      sightengine_data: check.rawData,
      status: "rejected",
    });
    return { ...failure(profilePhotoRefusal(check.rules), 422), code: "rejected", rules: check.rules };
  }

  let url: string;
  try {
    ({ url } = await uploadToR2(BUCKET, key, Buffer.from(file.bytes), type));
  } catch (error) {
    console.error("[profile photos] R2 write failed:", error);
    return { ...failure(uploadErrorText("storage", "photo"), 502), code: "storage" };
  }

  const nextOrder = rows.reduce((max, r) => Math.max(max, (r.display_order ?? 0) + 1), 0);
  const { data: inserted, error } = await admin
    .from("profile_photos")
    .insert({ user_id: userId, photo_url: url, photo_key: key, alt_text: alt.value, display_order: nextOrder })
    .select(COLUMNS)
    .single();
  if (error || !inserted) {
    await deleteFromR2(BUCKET, key).catch(() => undefined);
    if (error?.code === "23514") {
      return { ...failure(PROFILE_PHOTOS_COPY.limit(MAX_PROFILE_PHOTOS), 409), code: "limit" };
    }
    console.error("[profile photos] insert failed:", error);
    return { ...failure(uploadErrorText("storage", "photo"), 500), code: "storage" };
  }

  const photos = await listProfilePhotos(supabase, userId);
  const photo = photos.find((p) => p.id === (inserted as PhotoRow).id) ?? toPhoto(inserted as PhotoRow, photos.length);
  return { success: true, photo, photos };
}

type Result<T extends Record<string, unknown>> = ({ success: true } & T) | WriteFailure;

/** Change one of your photos' alt text (empty removes it). */
export async function setProfilePhotoAlt(
  supabase: SupabaseClient,
  userId: string,
  photoId: string,
  altRaw: unknown,
): Promise<Result<{ photo: ProfilePhoto }>> {
  const alt = normaliseAltText(altRaw);
  if (!alt.ok) return failure(alt.error, 400);
  const { data, error } = await createAdminClient()
    .from("profile_photos")
    .update({ alt_text: alt.value })
    .eq("id", photoId)
    .eq("user_id", userId)
    .select(COLUMNS);
  if (error) {
    console.error("[profile photos] alt failed:", error);
    return failure("Couldn't save the alt text. Please try again.", 500);
  }
  const row = ((data ?? []) as PhotoRow[])[0];
  if (!row) return failure("Photo not found", 404);
  const photos = await listProfilePhotos(supabase, userId);
  return { success: true, photo: photos.find((p) => p.id === row.id) ?? toPhoto(row, 0) };
}

/** Put your photos in this order: every one of them, once. */
export async function reorderProfilePhotos(
  supabase: SupabaseClient,
  userId: string,
  order: unknown,
): Promise<Result<{ photos: ProfilePhoto[] }>> {
  const current = await listProfilePhotos(supabase, userId);
  if (!isPhotoOrder(order, current.map((p) => p.id))) {
    return failure("ids must list each of your photos once", 400);
  }
  const { error } = await rpcAs(userId, "reorder_profile_photos", { p_ids: order });
  if (error) {
    console.error("[profile photos] reorder failed:", error);
    return failure("Couldn't reorder your photos. Please try again.", 500);
  }
  return { success: true, photos: await listProfilePhotos(supabase, userId) };
}

/** Delete one of your photos (and its file). Deleting one that's gone is fine. */
export async function deleteProfilePhoto(
  supabase: SupabaseClient,
  userId: string,
  photoId: string,
): Promise<Result<{ deleted: true; photos: ProfilePhoto[] }>> {
  const { data, error } = await createAdminClient()
    .from("profile_photos")
    .delete()
    .eq("id", photoId)
    .eq("user_id", userId)
    .select("id, photo_key");
  if (error) {
    console.error("[profile photos] delete failed:", error);
    return failure("Couldn't delete the photo. Please try again.", 500);
  }
  const key = ((data ?? []) as { photo_key?: string | null }[])[0]?.photo_key;
  if (key) await deleteFromR2(BUCKET, key).catch((e) => console.error("[profile photos] R2 delete failed:", e));
  return { success: true, deleted: true, photos: await listProfilePhotos(supabase, userId) };
}
