import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { taggedPostIds } from "@/api/search";
import { PostList } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { Screen } from "@/components/ui";
import { isExplicitTag } from "@/lib/tags";
import { useSession } from "@/state/accounts";

/** Posts with a tag. Explicit tags show nothing in the app (src/lib/tags.ts). */
export default function Tag() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { supabase } = useSession();
  // One page: tags list the latest 40.
  const fetchIds = useCallback(async () => ({ ids: await taggedPostIds(supabase, slug), next: null }), [supabase, slug]);
  return (
    <Screen>
      <TopBar back title={isExplicitTag({ tag: slug }) ? "Tag" : `#${slug}`} search={false} />
      <PostList cacheKey={`tag:${slug}`} fetchIds={fetchIds} empty={{ title: "No posts with this tag" }} />
    </Screen>
  );
}
