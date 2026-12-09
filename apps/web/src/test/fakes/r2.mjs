import fake from "./state.mjs";
export async function uploadToR2(bucket, key, _body, contentType) {
  if (fake.r2Fails) throw new Error("R2 is down");
  fake.uploads.push({ bucket, key, contentType });
  return { url: `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${bucket}/${key}`, key };
}
export async function deleteFromR2() {}
export function generateFileKey(userId, filename, prefix = "") {
  const ext = filename.split(".").pop() || "jpg";
  return `${prefix ? `${prefix}/` : ""}${userId}/1-test.${ext}`;
}
export function exportBucket() {
  return "ostracon-exports";
}
export async function putPrivateObject(bucket, key, body, contentType) {
  fake.privateObjects.push({ bucket, key, body, contentType });
}
export async function signedDownloadUrl(bucket, key, seconds) {
  return `https://r2.test/${bucket}/${key}?X-Amz-Expires=${seconds}&X-Amz-Signature=sig`;
}
