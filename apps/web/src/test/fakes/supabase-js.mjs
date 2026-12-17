// An in-memory stand-in for @supabase/supabase-js, enough for the routes:
// tables, filters, unique keys and a simplified RLS (writes and reads of
// owner-only tables are limited to the caller's rows).
import { randomUUID } from "node:crypto";
import fake from "./state.mjs";

/** Owner column per table, for the user role. */
const OWNER = {
  follows: "follower_id",
  blocked_users: "blocker_id",
  muted_users: "muter_id",
  push_tokens: "user_id",
  profiles: "id",
  profile_private: "user_id",
  community_members: "user_id",
  community_join_requests: "user_id",
  conversations: "initiated_by",
  messages: "sender_id",
  notifications: "user_id",
  saved_fragments: "user_id",
  fragment_reactions: "user_id",
  muted_conversations: "user_id",
  muted_words: "user_id",
  profile_photos: "user_id",
};
/** Tables only the server (service role) writes (comment likes: migration 018). */
const SERVER_WRITES = new Set(["comment_reactions"]);
/** Tables only the owner can read. */
const PRIVATE = new Set(["muted_conversations", "push_tokens", "profile_private", "blocked_users", "muted_users", "notifications", "saved_fragments", "muted_words"]);
/** Migration 032: clients can't touch this table at all. */
const CLOSED = new Set(["fragment_reactions"]);
/** Migration 032: the rows a signed-in caller can read. */
const SCOPED = {
  comment_reactions: (r, uid) => r.user_id === uid,
  follows: (r, uid) => r.follower_id === uid || r.following_id === uid,
  community_members: (r, uid) =>
    r.user_id === uid || r.role === "admin" || r.role === "moderator" ||
    table("community_members").some((m) => m.community_id === r.community_id && m.user_id === uid && (m.role === "admin" || m.role === "moderator")),
};
/**
 * Functions that write (032): the server only, as <name>_as with the person
 * in p_actor. A test's fake.rpc.<name> gets (args, uid) either way, and
 * rpcCalls notes the plain name and who it was for.
 */
const SERVER_RPCS = new Set([
  "set_fragment_reaction", "create_notification", "report_message", "accept_terms", "review_blocked_dms",
  "touch_activity", "reorder_profile_photos", "leave_group", "invite_to_group",
]);
/** The scoped reads of migration 031, from the tables; a test's own fake.rpc handler wins. */
const READ_RPCS = {
  comment_like_summaries: ({ p_comment_ids }, uid) => ({
    data: p_comment_ids
      .map((id) => ({ id, likes: table("comment_reactions").filter((r) => r.comment_id === id) }))
      .filter((c) => c.likes.length)
      .map((c) => ({ comment_id: c.id, like_count: c.likes.length, liked: c.likes.some((r) => r.user_id === uid) })),
    error: null,
  }),
  follow_counts: ({ p_user_id }) => ({
    data: [{
      followers: table("follows").filter((r) => r.following_id === p_user_id).length,
      following: table("follows").filter((r) => r.follower_id === p_user_id).length,
    }],
    error: null,
  }),
  follow_people: ({ p_user_id, p_which }, uid) => {
    const follows = (a, b) => table("follows").some((r) => r.follower_id === a && r.following_id === b);
    return {
      data: table("follows")
        .filter((r) => (p_which === "followers" ? r.following_id : r.follower_id) === p_user_id)
        .map((r) => (p_which === "followers" ? r.follower_id : r.following_id))
        .map((id) => ({ user_id: id, viewer_follows: follows(uid, id), follows_viewer: follows(id, uid) })),
      error: null,
    };
  },
  profile_community_roles: ({ p_user_id }) => ({
    data: table("community_members").filter((r) => r.user_id === p_user_id).map((r) => ({ community_id: r.community_id, role: r.role })),
    error: null,
  }),
};
const UNIQUE = {
  follows: ["follower_id", "following_id"],
  blocked_users: ["blocker_id", "blocked_id"],
  muted_users: ["muter_id", "muted_id"],
  push_tokens: ["user_id", "token"],
  profiles: ["id"],
  profile_private: ["user_id"],
  community_members: ["community_id", "user_id"],
};

const table = (name) => (fake.db[name] ??= []);

function likeToRegex(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

class Query {
  constructor(client, name) {
    this.client = client;
    this.name = name;
    this.op = "select";
    this.filters = [];
    this.returning = false;
    this.mode = "many";
    this.max = Infinity;
    this.countOpts = null;
  }
  select(_cols, opts) {
    if (this.op === "select") this.countOpts = opts ?? null;
    else this.returning = true;
    return this;
  }
  insert(values) { this.op = "insert"; this.values = [].concat(values); return this; }
  upsert(values, opts) {
    this.op = "upsert";
    this.values = [].concat(values);
    this.onConflict = opts?.onConflict;
    this.ignoreDuplicates = !!opts?.ignoreDuplicates;
    return this;
  }
  update(values) { this.op = "update"; this.values = values; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c, v) { this.filters.push((r) => col(r, c) === v); return this; }
  neq(c, v) { this.filters.push((r) => col(r, c) !== v); return this; }
  in(c, vs) { this.filters.push((r) => vs.includes(col(r, c))); return this; }
  is(c, v) { this.filters.push((r) => (col(r, c) ?? null) === v); return this; }
  not(c, op, v) { this.filters.push((r) => (op === "is" ? (col(r, c) ?? null) !== v : col(r, c) !== v)); return this; }
  ilike(c, p) { const re = likeToRegex(p); this.filters.push((r) => typeof col(r, c) === "string" && re.test(col(r, c))); return this; }
  lte(c, v) { this.filters.push((r) => col(r, c) <= v); return this; }
  gte(c, v) { this.filters.push((r) => col(r, c) >= v); return this; }
  lt(c, v) { this.filters.push((r) => col(r, c) < v); return this; }
  gt(c, v) { this.filters.push((r) => col(r, c) > v); return this; }
  or(expr) { this.filters.push((r) => orMatches(expr, r)); return this; }
  order() { return this; }
  range(a, b) { this.max = b - a + 1; return this; }
  limit(n) { this.max = n; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  then(resolve, reject) { return Promise.resolve().then(() => this.run()).then(resolve, reject); }

  uid() { return this.client.uid(); }
  visible(rows) {
    if (this.client.role === "service") return rows;
    const owner = OWNER[this.name];
    if (PRIVATE.has(this.name)) {
      const uid = this.uid();
      // blocked_users / muted_users: your own rows only.
      return rows.filter((r) => r[owner] === uid);
    }
    if (SCOPED[this.name]) return rows.filter((r) => SCOPED[this.name](r, this.uid()));
    return rows;
  }
  mayWrite(row) {
    if (this.client.role === "service") return true;
    if (SERVER_WRITES.has(this.name)) return false;
    if (this.name === "conversations" && (this.op === "update" || this.op === "delete")) {
      // As the real policies (migrations 002, 003): accepted members update;
      // the creator deletes, and so does the person asked while it's a request.
      const uid = this.uid();
      const member = table("conversation_participants").some(
        (p) => p.conversation_id === row.id && p.user_id === uid && (p.status ?? "accepted") === "accepted",
      );
      if (row.initiated_by === uid) return true;
      if (this.op === "update") return member;
      return member && row.is_accepted === false;
    }
    const owner = OWNER[this.name];
    return !owner || row[owner] === this.uid();
  }
  match(rows) { return rows.filter((r) => this.filters.every((f) => f(r))); }
  finish(rows) {
    rows = rows.slice(0, this.max).map((r) => ({ ...r }));
    if (this.mode === "single") {
      return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { code: "PGRST116", message: "not one row" } };
    }
    if (this.mode === "maybe") {
      if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "more than one row" } };
      return { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null };
  }
  run() {
    const rows = table(this.name);
    if (this.client.role !== "service" && CLOSED.has(this.name)) {
      return { data: null, count: null, error: { code: "42501", message: `permission denied for table ${this.name}` } };
    }
    if (this.name === "fragments") rows.forEach((r) => (r.revision ??= 1));
    if (this.op === "select" && fake.failSelect === this.name) {
      return { data: null, count: null, error: { code: "57014", message: "timeout" } };
    }
    if (this.op === "update") fake.beforeUpdate?.(this.name);
    if (this.op === "select") {
      const found = this.match(this.visible(rows));
      if (this.countOpts?.head) return { data: null, count: found.length, error: null };
      return { ...this.finish(found), count: this.countOpts?.count ? found.length : undefined };
    }
    if (this.op === "insert" || this.op === "upsert") {
      const out = [];
      for (const value of this.values) {
        const row = { ...value };
        if (!this.mayWrite(row)) return { data: null, error: { code: "42501", message: "row-level security" } };
        const keys = this.onConflict ? this.onConflict.split(",") : UNIQUE[this.name];
        const existing = keys && rows.find((r) => keys.every((k) => r[k] === row[k]));
        if (existing) {
          if (this.op === "insert") return { data: null, error: { code: "23505", message: "duplicate key" } };
          if (this.ignoreDuplicates) continue;
          Object.assign(existing, row);
          out.push(existing);
        } else {
          if (!("id" in row) && !["follows", "blocked_users", "muted_users", "muted_conversations", "profile_private", "community_members"].includes(this.name)) row.id = randomUUID();
          rows.push(row);
          out.push(row);
        }
      }
      return this.finish(out);
    }
    const targets = this.match(rows).filter((r) => this.mayWrite(r));
    if (this.op === "update") {
      // The database counts revisions itself (migration 031).
      targets.forEach((r) => Object.assign(r, this.values, this.name === "fragments" ? { revision: r.revision + 1 } : {}));
      return this.returning ? this.finish(targets) : { data: null, error: null };
    }
    // delete
    fake.db[this.name] = rows.filter((r) => !targets.includes(r));
    return this.returning ? this.finish(targets) : { data: null, error: null };
  }
}

/** PostgREST or(): `a.eq.x,b.ilike.y` and `and(...)` groups (enough for the routes). */
function splitTop(expr) {
  const parts = [];
  let depth = 0, cur = "";
  for (const c of expr) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += c;
  }
  if (cur) parts.push(cur);
  return parts;
}
function condMatches(cond, row) {
  if (cond.startsWith("and(")) return splitTop(cond.slice(4, -1)).every((c) => condMatches(c, row));
  const [col, op, ...rest] = cond.split(".");
  const val = rest.join(".");
  switch (op) {
    case "eq": return String(row[col]) === val;
    case "ilike": return typeof row[col] === "string" && likeToRegex(val).test(row[col]);
    case "in": return val.replace(/^\(|\)$/g, "").split(",").includes(String(row[col]));
    case "is": return val === "null" ? row[col] == null : String(row[col]) === val;
    case "gt": return row[col] != null && String(row[col]) > val;
    default: return true;
  }
}
/**
 * A column, or an embedded one ("fragments.is_draft"): the rows carry their
 * embeds as PostgREST would return them, so a filter on an embed reads it.
 */
function col(row, c) {
  if (c in row || !c.includes(".")) return row[c];
  return c.split(".").reduce((v, k) => (v == null ? undefined : v[k]), row);
}

function orMatches(expr, row) { return splitTop(expr).some((c) => condMatches(c, row)); }

function makeClient({ role, token, cookie }) {
  const client = {
    role,
    uid() {
      if (role === "service") return null;
      if (cookie) return fake.cookieUser?.id ?? null;
      return fake.tokens[token]?.id ?? null;
    },
    from: (name) => new Query(client, name),
    async rpc(name, args) {
      const base = name.replace(/_as$/, "");
      if (SERVER_RPCS.has(base)) {
        if (name === base || role !== "service" || !args?.p_actor) {
          return { data: null, error: { code: "42501", message: `permission denied for function ${name}` } };
        }
        const { p_actor, ...rest } = args;
        fake.rpcCalls.push({ name: base, args: rest, uid: p_actor });
        return fake.rpc[base] ? fake.rpc[base](rest, p_actor) : { data: null, error: null };
      }
      fake.rpcCalls.push({ name, args, uid: client.uid() });
      const handler = fake.rpc[name] ?? READ_RPCS[name];
      return handler ? handler(args, client.uid()) : { data: null, error: null };
    },
    auth: {
      async getUser(jwt) {
        const user = cookie ? fake.cookieUser : fake.tokens[jwt ?? token] ?? null;
        return { data: { user }, error: user ? null : { message: "invalid token" } };
      },
      async getSession() {
        const user = cookie ? fake.cookieUser : fake.tokens[token] ?? null;
        if (!user) return { data: { session: null }, error: null };
        return { data: { session: { access_token: cookie ? fake.cookieToken ?? "cookie-token" : token, user } }, error: null };
      },
      async signOut() { fake.signOuts++; return { error: null }; },
      async verifyOtp({ email, token: code }) {
        const user = Object.values(fake.users).find((u) => u.email === email);
        if (!user || fake.otps[email] !== code) return { data: { session: null, user: null }, error: { message: "invalid" } };
        const session = {
          access_token: `access-${user.id}`,
          refresh_token: `refresh-${user.id}`,
          expires_in: 3600,
          expires_at: 1_900_000_000,
          token_type: "bearer",
          user,
        };
        return { data: { session, user }, error: null };
      },
      admin: {
        async deleteUser(id) { fake.deletedAuthUsers.push(id); return { error: null }; },
        async createUser({ email }) {
          const id = randomUUID();
          fake.users[id] = { id, email };
          return { data: { user: fake.users[id] }, error: null };
        },
        async generateLink({ email }) {
          const user = Object.values(fake.users).find((u) => u.email === email);
          if (!user) return { data: null, error: { message: "User not found" } };
          fake.otps[email] = "123456";
          return {
            data: {
              properties: {
                action_link: "https://supabase.test/auth/v1/verify?token=magic-token&type=magiclink",
                email_otp: "123456",
              },
            },
            error: null,
          };
        },
      },
    },
  };
  return client;
}

export function createClient(_url, key, opts) {
  if (key === process.env.SUPABASE_SERVICE_ROLE_KEY) return makeClient({ role: "service" });
  const header = opts?.global?.headers?.Authorization;
  if (header) return makeClient({ role: "user", token: header.replace(/^Bearer\s+/i, "") });
  return makeClient({ role: "anon" });
}

/** The cookie-signed client (src/test/fakes/supabase-server.mjs). */
export function cookieClient() {
  return makeClient({ role: "user", cookie: true });
}
