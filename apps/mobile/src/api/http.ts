import { API_URL } from "@/config";
import { refusalOf, type Refusal } from "@/lib/refusal";
import { UploadError } from "@/lib/upload";
import { CLIENT_HEADERS } from "./client";

/**
 * The JSON API (docs/api.md at the repo root). Every call carries the account's
 * access token as a Bearer token and X-Ostracon-Client. A refusal the
 * person can deal with (two-step code, updated Terms) is handed to
 * `onRefusal`; when it answers true the request is sent again, once, with
 * a fresh token.
 */

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === "string" ? body.error : `Request failed (${status})`);
    this.status = status;
    this.body = body;
  }
}

export type TokenSource = () => Promise<string | null>;

/** Deal with a refusal; resolve true to retry the request. */
export type RefusalHandler = (refusal: Refusal) => Promise<boolean>;

export type Api = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  del<T>(path: string, body?: unknown): Promise<T>;
  upload<T>(path: string, form: FormData): Promise<T>;
};

export function friendlyError(error: unknown): string {
  // Uploads already say what went wrong (src/api/upload.ts).
  if (error instanceof UploadError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 429) return "That's a lot at once. Give it a minute and try again.";
    if (error.status === 401) return "You've been signed out. Sign in again to carry on.";
    if (error.status === 503 && typeof error.body.error !== "string") return "Ostracon is busy right now. Try again in a moment.";
    if (error.body.code === "mfa_required") return "Enter your two-step code to carry on.";
    if (error.body.code === "terms_required") return "Please accept the updated Terms to carry on.";
    return error.message;
  }
  if (error instanceof Error && /network/i.test(error.message)) {
    return "Couldn't reach Ostracon. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

export function createApi(getToken: TokenSource, options: { base?: string; onRefusal?: RefusalHandler } = {}): Api {
  const base = options.base ?? API_URL;
  async function request<T>(method: string, path: string, body?: unknown, form?: FormData, retried = false): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = { Accept: "application/json", ...CLIENT_HEADERS };
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (form) payload = form;
    else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(`${base}${path}`, { method, headers, body: payload });
    let data: Record<string, unknown> = {};
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = { error: res.ok ? undefined : `Request failed (${res.status})` };
      }
    }
    if (!res.ok) {
      const refusal = refusalOf(res.status, data);
      if (refusal && options.onRefusal && !retried && (await options.onRefusal(refusal))) {
        return request<T>(method, path, body, form, true);
      }
      throw new ApiError(res.status, data);
    }
    return data as T;
  }
  return {
    get: (p) => request("GET", p),
    post: (p, b) => request("POST", p, b ?? {}),
    put: (p, b) => request("PUT", p, b ?? {}),
    patch: (p, b) => request("PATCH", p, b ?? {}),
    del: (p, b) => request("DELETE", p, b),
    upload: (p, f) => request("POST", p, undefined, f),
  };
}
