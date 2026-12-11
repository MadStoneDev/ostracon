import { File } from "expo-file-system";
import type { ProfilePhoto, ProfilePhotosResponse } from "@ostracon/shared/profile-photos";
import { uploadProblem } from "@ostracon/shared/uploads";
import { UploadError, uploadErrorMessage, uploadPart } from "@/lib/upload";
import { ApiError, type Api } from "./http";

/**
 * Profile photos (F.25, docs/api.md › Profile photos): up to six, checked by
 * the server's image rules. A refusal names the rule broken; it comes back
 * as an UploadError with that line.
 */
export const photosApi = {
  mine: (api: Api) => api.get<ProfilePhotosResponse>("/api/me/photos"),
  of: (api: Api, userId: string) => api.get<ProfilePhotosResponse>(`/api/users/${userId}/photos`),
  setAlt: (api: Api, id: string, alt: string | null) => api.patch<{ photo: ProfilePhoto }>(`/api/me/photos/${id}`, { alt }),
  reorder: (api: Api, ids: string[]) => api.put<ProfilePhotosResponse>("/api/me/photos/order", { ids }),
  remove: (api: Api, id: string) => api.del<ProfilePhotosResponse>(`/api/me/photos/${id}`),

  async add(api: Api, uri: string, mime: string | null | undefined, alt: string): Promise<ProfilePhoto[]> {
    const { name, type } = uploadPart("photo", mime);
    let bytes: Uint8Array;
    try {
      const file = new File(uri);
      const early = uploadProblem({ size: file.size, type }, "photo");
      if (early && early.code === "too_large") throw new UploadError(early.message);
      bytes = await file.bytes();
    } catch (e) {
      if (e instanceof UploadError) throw e;
      throw new UploadError(uploadErrorMessage("photo", "unreadable"));
    }
    const form = new FormData();
    // expo/fetch needs a part with bytes() (see src/api/upload.ts).
    form.append("file", { name, type, size: bytes.byteLength, bytes: async () => bytes } as unknown as Blob);
    if (alt.trim()) form.append("alt", alt.trim());
    try {
      return (await api.upload<ProfilePhotosResponse>("/api/me/photos", form)).photos;
    } catch (e) {
      if (e instanceof ApiError) {
        if ((e.body.code === "rejected" || e.body.code === "limit") && typeof e.body.error === "string") throw new UploadError(e.body.error);
        throw new UploadError(uploadErrorMessage("photo", { status: e.status, body: e.body }));
      }
      throw new UploadError(uploadErrorMessage("photo", "network"));
    }
  },
};
