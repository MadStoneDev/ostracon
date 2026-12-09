import Link from "next/link";

import { createClient } from "@/utils/supabase/server";
import { Avatar } from "@/components/ui/avatar";
import { formatCount } from "@ostracon/shared/format-count";
import HelpLinesCard from "@/components/crisis/help-lines-card";

const headingClass = "text-label uppercase text-pencil";
const cardClass = "flex flex-col rounded-card-lg border border-rule bg-sheet p-[18px]";

/**
 * The desktop side column (Desktop.dc.html), from 1280px: your communities
 * and the help lines.
 */
export default async function SideColumn({ userId }: { userId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("community_members")
    .select("joined_at, communities:community_id (id, name, display_name, avatar_url, member_count)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: false })
    .limit(6);

  type Row = {
    id: string;
    name: string;
    display_name: string | null;
    avatar_url: string | null;
    member_count: number | null;
  };
  const communities = (data ?? [])
    .map((m) => {
      const raw: unknown = m.communities;
      return (Array.isArray(raw) ? raw[0] : raw) as Row | null;
    })
    .filter((c): c is Row => !!c);

  return (
    <aside aria-label="More" className="sticky top-0 flex max-h-dvh flex-col gap-3.5 overflow-y-auto py-6">
      <section aria-labelledby="side-communities" className={`${cardClass} gap-3`}>
        <h2 id="side-communities" className={headingClass}>
          Your communities
        </h2>
        {communities.length === 0 ? (
          <p className="text-ui text-pencil">
            You haven&apos;t joined any yet.{" "}
            <Link href="/connect" className="text-coral-ink underline-offset-2 hover:underline">
              Find one
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {communities.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/connect/${c.name}`}
                  className="press -mx-2 flex min-h-tap items-center gap-2.5 rounded-field px-2 text-ui hover:bg-sand"
                >
                  <Avatar src={c.avatar_url} name={c.display_name || c.name} shape="community" size="sm" />
                  <span className="min-w-0 flex-1 truncate">{c.display_name || c.name}</span>
                  {typeof c.member_count === "number" && (
                    <span className="shrink-0 text-ui-xs text-pencil">
                      {formatCount(c.member_count)} {c.member_count === 1 ? "member" : "members"}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <HelpLinesCard />
    </aside>
  );
}
