/**
 * The account refusals every signed-in route can answer with (api.md ›
 * Account rules), and the queue of requests waiting while the person deals
 * with one. Pure, for `node --test`.
 *
 * - `mfa_required`: two-factor is on and the session is aal1. Ask for the
 *   authenticator code, then retry with the aal2 token.
 * - `terms_required`: show the current Terms and Privacy Policy, accept them
 *   (POST /api/account/terms), then retry.
 * - The others (suspended, banned, deactivated, setup_required,
 *   age_restricted) mean the gate is out of date: work it out again.
 */

import { ACCOUNT_GATE_CODES, type AccountGateCode } from "@ostracon/shared/api";

export type Refusal =
  | { code: "mfa_required" }
  | { code: "terms_required"; termsVersion: string | null; privacyVersion: string | null }
  | { code: "gate"; reason: GateCode };

const GATE_CODES = ACCOUNT_GATE_CODES;
export type GateCode = AccountGateCode;

/** The refusal in a response, or null for any other answer. */
export function refusalOf(status: number, body: unknown): Refusal | null {
  if (status !== 403 || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  if (b.code === "mfa_required") return { code: "mfa_required" };
  if (b.code === "terms_required") return { code: "terms_required", termsVersion: str(b.termsVersion), privacyVersion: str(b.privacyVersion) };
  if (typeof b.code === "string" && (GATE_CODES as readonly string[]).includes(b.code)) return { code: "gate", reason: b.code as GateCode };
  return null;
}

/** A refusal the person can resolve in place (then the request is retried). */
export type Prompt = Extract<Refusal, { code: "mfa_required" | "terms_required" }>;

export function isPrompt(r: Refusal): r is Prompt {
  return r.code === "mfa_required" || r.code === "terms_required";
}

/**
 * Requests waiting on one prompt. The first refusal opens the prompt; later
 * ones join it. Settling answers every waiter at once: `true` to retry,
 * `false` to give up (signed out, switched account, dismissed).
 */
export class PromptQueue {
  private waiters: ((retry: boolean) => void)[] = [];
  current: Prompt | null = null;

  /** Wait for the prompt; `opened` is true when this call opened it. */
  join(prompt: Prompt): { opened: boolean; done: Promise<boolean> } {
    const opened = this.current === null;
    if (opened) this.current = prompt;
    const done = new Promise<boolean>((resolve) => this.waiters.push(resolve));
    return { opened, done };
  }

  settle(retry: boolean): void {
    const waiting = this.waiters;
    this.waiters = [];
    this.current = null;
    for (const w of waiting) w(retry);
  }

  get size(): number {
    return this.waiters.length;
  }
}

/** The body for POST /api/account/terms, or null without both versions. */
export function termsAcceptBody(v: { termsVersion: string | null; privacyVersion: string | null }): { termsVersion: string; privacyVersion: string } | null {
  return v.termsVersion && v.privacyVersion ? { termsVersion: v.termsVersion, privacyVersion: v.privacyVersion } : null;
}
