import { API_URL } from "@/config";

/**
 * The JSON write API (ostracon/docs/api.md). Every call carries the current
 * account's access token as a Bearer token.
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

export type Api = {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  del<T>(path: string, body?: unknown): Promise<T>;
  upload<T>(path: string, form: FormData): Promise<T>;
};

export function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return "That's a lot at once. Give it a minute and try again.";
    if (error.status === 401) return "You've been signed out. Sign in again to carry on.";
    return error.message;
  }
  if (error instanceof Error && /network/i.test(error.message)) {
    return "Couldn't reach Ostracon. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

export function createApi(getToken: TokenSource, base = API_URL): Api {
  async function request<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = { Accept: "application/json" };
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
    if (!res.ok) throw new ApiError(res.status, data);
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
