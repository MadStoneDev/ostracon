// Route test helpers. Import "./register.mjs" before this file, and load
// routes with `await import(...)` so the hooks apply.
import fake, { resetFake } from "./fakes/state.mjs";
import { PRIVACY_VERSION, TERMS_VERSION } from "@ostracon/shared/legal";

export { fake };

export const ALICE = "a11ce000-0000-4000-8000-000000000001";
export const BOB = "b0b00000-0000-4000-8000-000000000002";
export const SAM = "5a300000-0000-4000-8000-000000000003"; // suspended
export const NEW = "fe300000-0000-4000-8000-000000000004"; // signed up, no profile yet
export const KID = "c1d00000-0000-4000-8000-000000000005"; // under 21 (legacy row)
export const BANNED = "ba300000-0000-4000-8000-000000000006";

const future = () => new Date(Date.now() + 7 * 864e5).toISOString();
const twentyYearsAgo = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 20);
  return d.toISOString().slice(0, 10);
};

/** A fresh world: five accounts, with Bearer tokens `tok-<name>`. */
export function seed() {
  resetFake();
  const people = [
    [ALICE, "alice", "active", null, "1990-01-01"],
    [BOB, "bob", "active", null, "1985-06-15"],
    [SAM, "sam", "suspended", future(), "1980-03-03"],
    [KID, "kid", "active", null, twentyYearsAgo()],
    [BANNED, "ban", "banned", null, "1979-01-01"],
  ];
  fake.db.profiles = people.map(([id, username, account_status, suspended_until]) => ({
    id,
    username,
    display_name: null,
    bio: null,
    account_status,
    suspended_until,
  }));
  fake.db.profile_private = people.map(([id, , , , dob]) => ({ user_id: id, date_of_birth: dob, settings: {}, show_nsfw: false }));
  // Everyone set up has accepted the current Terms (clear a row to test terms_required).
  fake.db.terms_acceptances = people.map(([id]) => ({
    user_id: id,
    terms_version: TERMS_VERSION,
    privacy_version: PRIVACY_VERSION,
    accepted_at: new Date().toISOString(),
  }));
  for (const [id, name] of [...people, [NEW, "new"]]) {
    fake.users[id] = { id, email: `${name}@example.com` };
    fake.tokens[`tok-${name}`] = fake.users[id];
  }
  return fake;
}

/** A Supabase-shaped access token carrying `aal`, for two-factor tests. */
export function jwtWith(claims) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.sig`;
}

/**
 * Turns on two-factor for a user and gives them Bearer tokens
 * `tok-<name>-aal1` and `tok-<name>-aal2` (JWT-shaped, as Supabase's are),
 * plus `fake.cookieToken` for the cookie session.
 */
export function withTwoFactor(userId) {
  const user = fake.users[userId];
  user.factors = [{ id: "f1", factor_type: "totp", status: "verified" }];
  const aal1 = jwtWith({ sub: userId, aal: "aal1" });
  const aal2 = jwtWith({ sub: userId, aal: "aal2" });
  fake.tokens[aal1] = user;
  fake.tokens[aal2] = user;
  return { aal1, aal2 };
}

/** Signs the browser in as this user (the session cookie). */
export function cookieAs(userId) {
  fake.cookieUser = userId ? fake.users[userId] : null;
}

/** Fills the rate limit for every key containing `match`. */
export function exhaust(prefix, key, limit) {
  fake.redis.counts.set(`${prefix}:${key}`, limit);
}

/**
 * A request. `as`: "bearer:<name>", "cookie" (send no Authorization header;
 * set the cookie user with cookieAs) or nothing.
 */
export function req(method, path, { as, body, headers = {}, raw, token } = {}) {
  const h = new Headers(headers);
  if (as?.startsWith("bearer:")) h.set("authorization", `Bearer tok-${as.slice(7)}`);
  if (token) h.set("authorization", `Bearer ${token}`);
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) {
    payload = JSON.stringify(body);
    if (!h.has("content-type")) h.set("content-type", "application/json");
  }
  return new Request(`https://ostracon.test${path}`, { method, headers: h, body: payload });
}

export const params = (p) => ({ params: Promise.resolve(p) });

export async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Waits for after() callbacks. */
export async function settled() {
  await Promise.all(fake.afters);
}
