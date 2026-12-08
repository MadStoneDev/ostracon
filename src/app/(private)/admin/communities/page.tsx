import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { requireAdminContext } from "@/utils/admin";
import AdminCommunityRow from "@/components/admin/admin-community-row";
import { IconSearch, IconUsersGroup, IconX } from "@tabler/icons-react";
import { AdminCard, AdminEmpty, AdminHeader } from "@/components/admin/admin-ui";
import { Input } from "@/components/ui/input";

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
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Communities"
        description={
          ctx.isAdmin
            ? "Inspect or delete any community on the site."
            : "Read-only — only admins can delete communities."
        }
      />

      <form role="search" className="relative w-full lg:max-w-md">
        <IconSearch
          size={18}
          stroke={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-pencil"
        />
        <Input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search by name or description…"
          aria-label="Search communities"
          className="pl-10 pr-12 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <Link
            href="/admin/communities"
            aria-label="Clear"
            className="press absolute right-0.5 top-px grid size-11 place-items-center rounded-pill text-pencil hover:text-ink"
          >
            <IconX size={18} stroke={1.5} aria-hidden="true" />
          </Link>
        )}
      </form>

      {!communities || communities.length === 0 ? (
        <AdminEmpty
          icon={<IconUsersGroup stroke={1.5} />}
          title={query ? `No communities match "${query}".` : "No communities yet."}
        />
      ) : (
        <AdminCard as="ul">
          {communities.map((c) => (
            <AdminCommunityRow
              key={c.id}
              community={c}
              canDelete={ctx.isAdmin}
            />
          ))}
        </AdminCard>
      )}
    </div>
  );
}
