import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { requireAdminContext } from "@/utils/admin";
import AdminCommunityRow from "@/components/admin/admin-community-row";
import { IconSearch, IconX } from "@tabler/icons-react";

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminCommunities({ searchParams }: PageProps) {
  const ctx = await requireAdminContext();
  const { q = "" } = await searchParams;
  const query = q.trim();
  const supabase = await createClient();

  let communityQuery = supabase
    .from("communities")
    .select(
      "id, name, display_name, description, is_nsfw, member_count, created_by, created_at",
    )
    .order("member_count", { ascending: false })
    .limit(100);

  if (query) {
    const like = `%${query}%`;
    communityQuery = communityQuery.or(
      `name.ilike.${like},display_name.ilike.${like},description.ilike.${like}`,
    );
  }

  const { data: communities } = await communityQuery;

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Communities</h1>
        <p className="text-sm opacity-60">
          {ctx.isAdmin
            ? "Inspect or delete any community on the site."
            : "Read-only — only admins can delete communities."}
        </p>
      </header>

      <form className="relative max-w-md">
        <IconSearch
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
        />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search by name or description…"
          className="w-full pl-9 pr-9 py-2.5 text-sm rounded-full bg-neutral-100 dark:bg-neutral-900 border border-transparent focus:border-primary focus:outline-none transition-all"
        />
        {query && (
          <Link
            href="/admin/communities"
            aria-label="Clear"
            className="absolute right-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
          >
            <IconX size={14} />
          </Link>
        )}
      </form>

      {!communities || communities.length === 0 ? (
        <div className="py-12 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <p className="text-sm opacity-60">
            {query ? `No communities match "${query}".` : "No communities yet."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-1">
          {communities.map((c) => (
            <AdminCommunityRow
              key={c.id}
              community={c}
              canDelete={ctx.isAdmin}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
