import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { r2PublicBases, r2PublicUrl } from "@/lib/r2-url";

let _client: S3Client | null = null;

function getR2Client(): S3Client {
  if (!_client) {
    _client = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT!,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return _client;
}

export type R2Bucket = "ostracon-avatars" | "ostracon-images";

/**
 * Upload a file to R2 and return its public URL (src/lib/r2-url.ts). Throws
 * when the bucket has no public address configured, before writing, so an
 * object is never stored that nobody could load.
 */
export async function uploadToR2(
  bucket: R2Bucket,
  key: string,
  body: Buffer | Uint8Array | Blob,
  contentType: string,
): Promise<{ url: string; key: string }> {
  const url = r2PublicUrl(r2PublicBases(), bucket, key);
  if (!url) {
    throw new Error(`No public URL configured for R2 bucket ${bucket} (NEXT_PUBLIC_R2_AVATARS_URL / NEXT_PUBLIC_R2_IMAGES_URL)`);
  }
  const client = getR2Client();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      // Keys are unique per upload, so the object never changes.
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return { url, key };
}

/**
 * Delete a file from R2.
 */
export async function deleteFromR2(
  bucket: R2Bucket,
  key: string,
): Promise<void> {
  const client = getR2Client();

  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

/**
 * Generate a unique file key with path prefix.
 */
export function generateFileKey(
  userId: string,
  filename: string,
  prefix = "",
): string {
  const ext = (filename.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  const path = prefix ? `${prefix}/` : "";
  return `${path}${userId}/${timestamp}-${random}.${ext}`;
}

/**
 * The private bucket for account exports (R2_EXPORT_BUCKET, default
 * "ostracon-exports"). It must not be public: exports are only reached
 * through signed links. Give it a lifecycle rule deleting objects after
 * 7 days.
 */
export function exportBucket(): string {
  return process.env.R2_EXPORT_BUCKET || "ostracon-exports";
}

/** Store an object in a private bucket (no public URL). */
export async function putPrivateObject(
  bucket: string,
  key: string,
  body: string | Uint8Array,
  contentType: string,
  downloadName?: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ...(downloadName ? { ContentDisposition: `attachment; filename="${downloadName}"` } : {}),
    }),
  );
}

/** A signed download link, valid for `expiresInSeconds` (at most 7 days). */
export async function signedDownloadUrl(
  bucket: string,
  key: string,
  expiresInSeconds: number,
): Promise<string> {
  return getSignedUrl(getR2Client(), new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: Math.min(expiresInSeconds, 7 * 24 * 60 * 60),
  });
}
