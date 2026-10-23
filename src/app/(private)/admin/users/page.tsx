import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { requireAdminContext } from "@/utils/admin";
import UserRowActions from "@/components/admin/user-row-actions";
import UserSearchBar from "@/components/admin/user-search-bar";

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminUsers({ searchParams }: PageProps) {
  const ctx = await requireAdminContext();
  const { q = "" } = await searchParams;
  const query = q.trim();
  const supabase = await createClient();

  let usersQuery = supabase
    .from("profiles")
    .select("id, username, avatar_url, bio, is_admin, is_moderator, account_status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (query) {
    const like = `%${query}%`;
    usersQuery = usersQuery.or(`username.ilike.${like},bio.ilike.${like}`);
  }

  const { data: users } = await usersQuery;

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Users</h1>
        <p className="text-sm opacity-60">Search, suspend, ban, or promote accounts.</p>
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
                      href={`/profile/${u.username}`}
                      className="text-sm font-semibold hover:underline truncate"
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
                  <div className="text-xs opacity-50 font-mono truncate">{u.id}</div>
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
