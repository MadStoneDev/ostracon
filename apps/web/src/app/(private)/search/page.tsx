import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import SearchResults from "@/components/search/search-results";
import { loadSearch } from "@/lib/server/search";
import { normaliseQuery, parseSearchTab } from "@ostracon/shared/search";

export const metadata = { title: "Search | Ostracon" };

/** Search (Search.dc.html): /search?q=&tab=all|people|posts|stories|communities|tags. */
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const query = normaliseQuery(params.q);
  const tab = parseSearchTab(params.tab);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const results = await loadSearch(supabase, user.id, query, tab);
  return <SearchResults query={query} tab={tab} results={results} />;
}
