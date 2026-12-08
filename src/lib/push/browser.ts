/**
 * This browser's web push subscription, as stored in push_tokens.token
 * (JSON of PushSubscription.toJSON()), or null when it has none. Client only;
 * never throws.
 */
export async function browserPushToken(): Promise<string | null> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? JSON.stringify(sub.toJSON()) : null;
  } catch {
    return null;
  }
}
