import {
  UPLOAD_TARGETS,
  uploadFailureMessage,
  uploadProblem,
  type UploadKind,
} from "@ostracon/shared/uploads";

/**
 * Client-side upload helper: sends a file to /api/upload (which checks
 * images with Sightengine and stores them in R2). Refuses early when the
 * file is too big or the wrong type, and on failure throws an Error whose
 * message says what went wrong (packages/shared/src/uploads.ts).
 */
export async function uploadFile(file: File, kind: UploadKind): Promise<{ url: string; key: string }> {
  const early = uploadProblem({ size: file.size, type: file.type }, kind);
  if (early) throw new Error(early.message);

  const { bucket, prefix } = UPLOAD_TARGETS[kind];
  const formData = new FormData();
  formData.append("file", file);
  formData.append("bucket", bucket);
  formData.append("prefix", prefix);

  let response: Response;
  try {
    response = await fetch("/api/upload", { method: "POST", body: formData });
  } catch {
    throw new Error(uploadFailureMessage(0, null, kind));
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!response.ok) throw new Error(uploadFailureMessage(response.status, body, kind));
  if (!body || typeof body.url !== "string") throw new Error(uploadFailureMessage(500, body, kind));
  return { url: body.url, key: typeof body.key === "string" ? body.key : "" };
}
