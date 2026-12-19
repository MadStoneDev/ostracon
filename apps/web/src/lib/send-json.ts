/**
 * Call one of our own JSON routes from the browser (the session cookie goes
 * with it). Never throws: an error comes back as the line to show.
 */
export async function sendJson<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: Record<string, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; error: string; code?: string }> {
  try {
    const res = await fetch(path, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (res.ok) return { ok: true, data };
    return { ok: false, error: data.error || "Something went wrong. Please try again.", code: data.code };
  } catch {
    return { ok: false, error: "Couldn't reach Ostracon. Check your connection and try again." };
  }
}
