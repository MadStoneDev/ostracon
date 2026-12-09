import { File } from "expo-file-system";
import { UPLOAD_TARGETS, uploadProblem, type UploadKind } from "@ostracon/shared/uploads";
import { UploadError, uploadErrorMessage, uploadPart } from "@/lib/upload";
import { ApiError, type Api } from "./http";

/**
 * Upload a local file (a picked photo, a recorded voice note) to POST
 * /api/upload and return its URL. Throws UploadError with a line saying
 * what went wrong: too big, wrong type, refused by the image check, or no
 * connection.
 *
 * The file goes as a part with `bytes()`: expo/fetch (the app's fetch since
 * Expo SDK 52) can't send React Native's `{ uri, name, type }` parts and
 * threw "Unsupported FormDataPart implementation", which the app showed as
 * "Something went wrong" (F.19).
 */
export async function uploadFile(api: Api, uri: string, kind: UploadKind, mime?: string | null): Promise<string> {
  const { name, type } = uploadPart(kind, mime);
  let bytes: Uint8Array;
  try {
    const file = new File(uri);
    const early = uploadProblem({ size: file.size, type }, kind);
    if (early && early.code === "too_large") throw new UploadError(early.message);
    bytes = await file.bytes();
  } catch (e) {
    if (e instanceof UploadError) throw e;
    throw new UploadError(uploadErrorMessage(kind, "unreadable"));
  }
  const form = new FormData();
  const part = { name, type, size: bytes.byteLength, bytes: async () => bytes };
  form.append("file", part as unknown as Blob);
  form.append("prefix", UPLOAD_TARGETS[kind].prefix);
  try {
    const r = await api.upload<{ url: string }>("/api/upload", form);
    return r.url;
  } catch (e) {
    if (e instanceof ApiError) throw new UploadError(uploadErrorMessage(kind, { status: e.status, body: e.body }));
    throw new UploadError(uploadErrorMessage(kind, "network"));
  }
}
