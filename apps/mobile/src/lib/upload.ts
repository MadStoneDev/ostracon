/**
 * What the app sends to POST /api/upload for each kind of upload (the
 * part's file name and type) and how a failure is worded
 * (packages/shared/src/uploads.ts). Pure, for `node --test`.
 */
import { UPLOAD_TARGETS, uploadExtension, uploadFailureMessage, uploadErrorText, type UploadKind } from "@ostracon/shared/uploads";

/** The multipart part's name and type. The server reads images from their bytes. */
export function uploadPart(kind: UploadKind, mime: string | null | undefined): { name: string; type: string } {
  if (UPLOAD_TARGETS[kind].media === "audio") return { name: "voice.m4a", type: "audio/mp4" };
  const lower = (mime ?? "").toLowerCase().replace("image/jpg", "image/jpeg");
  const type = /^image\/(jpeg|png|webp|gif|heic|heif)$/.test(lower) ? lower : "image/jpeg";
  return { name: `${UPLOAD_TARGETS[kind].prefix}.${uploadExtension(type) === "bin" ? "heic" : uploadExtension(type)}`, type };
}

/** A failed upload, with the line to show the person. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

/** The message for an upload that failed: a refusal from the server, or no connection. */
export function uploadErrorMessage(kind: UploadKind, failure: { status: number; body: Record<string, unknown> } | "network" | "unreadable"): string {
  if (failure === "network") return uploadErrorText("network", kind);
  if (failure === "unreadable") return "We couldn't open that file on your phone. Please pick another.";
  return uploadFailureMessage(failure.status, failure.body, kind);
}
