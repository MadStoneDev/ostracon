/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import Link from "next/link";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext } from "@/utils/admin";
import UserRowActions from "@/components/admin/user-row-actions";
import UserSearchBar from "@/components/admin/user-search-bar";

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminUsers({ searchParams }: PageProps) {
  const ctx = await requireAdminContext();
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 200);

  // A user id (links from the queue): straight to their page.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query)) {
    redirect(`/admin/users/${query.toLowerCase()}`);
  }

  // Staff only (checked above); the service role can read emails.
  const admin = createAdminClient();
  const columns = "id, username, avatar_url, bio, is_admin, is_moderator, account_status, created_at";
  const username = query.replace(/^@/, "");

  let users: Record<string, any>[] = [];
  const emails = new Map<string, string>();
  if (!query) {
    const { data } = await admin
      .from("profiles")
      .select(columns)
      .order("created_at", { ascending: false })
      .limit(50);
    users = data ?? [];
  } else {
    // Username (letters, numbers and _ only, so safe in a pattern) and email.
    const safe = username.replace(/[^a-zA-Z0-9_]/g, "");
    const [{ data: byName }, { data: byEmail }] = await Promise.all([
      safe
        ? admin
            .from("profiles")
            .select(columns)
            .ilike("username", `%${safe.replace(/_/g, "\\_")}%`)
            .order("created_at", { ascending: false })
            .limit(50)
        : Promise.resolve({ data: [] as Record<string, any>[] }),
      query.length >= 3
        ? admin.rpc("admin_find_users_by_email", { p_query: query })
        : Promise.resolve({ data: [] as { id: string; email: string }[] }),
    ]);
    for (const row of (byEmail ?? []) as { id: string; email: string }[]) emails.set(row.id, row.email);
    const missing = [...emails.keys()].filter((id) => !(byName ?? []).some((u) => u.id === id));
    const { data: emailProfiles } = missing.length
      ? await admin.from("profiles").select(columns).in("id", missing)
      : { data: [] as Record<string, any>[] };
    users = [...(byName ?? []), ...(emailProfiles ?? [])];
    // Exact username first.
    users.sort(
      (a, b) =>
        Number(b.username?.toLowerCase() === username.toLowerCase()) -
        Number(a.username?.toLowerCase() === username.toLowerCase()),
    );
  }

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Users</h1>
        <p className="text-sm opacity-60">Find someone by username or email. Tap a name for their history and actions.</p>
      </header>

      <UserSearchBar initialQuery={query} />

      {!users || users.length === 0 ? (
        <div className="py-12 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <p className="text-sm opacity-60">
            {query ? `No users match "${query}".` : "No users yet."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-1">
          {users.map((u) => {
            const roleLabel = u.is_admin ? "admin" : u.is_moderator ? "mod" : null;
            const status = u.account_status ?? "active";
            return (
              <li
                key={u.id}
                className="flex items-center gap-3 p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:border-primary/30 transition-colors"
              >
                <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-neutral-800 flex-shrink-0 overflow-hidden">
                  {u.avatar_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={u.avatar_url} alt="" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="text-sm font-semibold hover:underline truncate py-1"
                    >
                      @{u.username}
                    </Link>
                    {roleLabel && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded bg-primary/10 text-primary">
                        {roleLabel}
                      </span>
                    )}
                    {status !== "active" && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${
                          status === "banned"
                            ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {status}
                      </span>
                    )}
                  </div>
                  <div className="text-xs opacity-50 truncate">
                    {emails.get(u.id) ?? <span className="font-mono">{u.id}</span>}
                  </div>
                </div>
                <UserRowActions
                  userId={u.id}
                  username={u.username}
                  isSelf={u.id === ctx.userId}
                  isAdmin={ctx.isAdmin}
                  currentStatus={status}
                  currentRole={u.is_admin ? "admin" : u.is_moderator ? "moderator" : "member"}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
