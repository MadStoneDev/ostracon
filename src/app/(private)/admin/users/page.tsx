/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import Link from "next/link";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireAdminContext } from "@/utils/admin";
import UserRowActions from "@/components/admin/user-row-actions";
import UserSearchBar from "@/components/admin/user-search-bar";
import { IconUsers } from "@tabler/icons-react";
import { AdminCard, AdminEmpty, AdminHeader, Pill } from "@/components/admin/admin-ui";
import { Avatar } from "@/components/ui/avatar";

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
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Users"
        description="Find someone by username or email. Tap a name for their history and actions."
      />

      <UserSearchBar initialQuery={query} />

      {!users || users.length === 0 ? (
        <AdminEmpty
          icon={<IconUsers stroke={1.5} />}
          title={query ? `No users match "${query}".` : "No users yet."}
        />
      ) : (
        // overflow-visible: the row menu opens below its button.
        <AdminCard as="ul" className="overflow-visible">
          {users.map((u) => {
            const roleLabel = u.is_admin ? "admin" : u.is_moderator ? "mod" : null;
            const status = u.account_status ?? "active";
            return (
              <li
                key={u.id}
                className="relative flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors duration-160 ease-out first:rounded-t-card last:rounded-b-card hover:bg-paper/70"
              >
                <Avatar src={u.avatar_url} name={u.username ?? "?"} size="md" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {/* The whole row opens the user; the menu sits above it. */}
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="min-w-0 truncate text-ui-lg font-medium text-ink underline-offset-2 after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:-outline-offset-2"
                    >
                      @{u.username}
                    </Link>
                    {roleLabel && <Pill tone="accent">{roleLabel}</Pill>}
                    {status !== "active" && (
                      <Pill tone={status === "banned" ? "urgent" : "due"}>{status}</Pill>
                    )}
                  </div>
                  <div className="truncate text-ui-sm text-pencil">
                    {emails.get(u.id) ?? <span className="font-mono text-ui-xs">{u.id}</span>}
                  </div>
                </div>
                <div className="relative z-10 shrink-0">
                  <UserRowActions
                    userId={u.id}
                    username={u.username}
                    isSelf={u.id === ctx.userId}
                    isAdmin={ctx.isAdmin}
                    currentStatus={status}
                    currentRole={u.is_admin ? "admin" : u.is_moderator ? "moderator" : "member"}
                  />
                </div>
              </li>
            );
          })}
        </AdminCard>
      )}
    </div>
  );
}
