import { useLocalSearchParams } from "expo-router";
import { FlatList, View } from "react-native";
import { userCommunities, type ProfileCommunity } from "@/api/communities";
import { profileByUsername } from "@/api/profiles";
import { CommunityRow } from "@/components/CommunityRow";
import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, ErrorNote, Loading, Screen } from "@/components/ui";
import { goToTab } from "@/lib/nav";
import { useSession } from "@/state/accounts";
import { useCached, useRevalidateOnFocus } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { communitiesEmpty } from "@ostracon/shared/profile-copy";

type Loaded = { own: boolean; communities: ProfileCommunity[] };

/**
 * The communities someone's in (GET /api/users/:handle/communities, what
 * you may see), as the website's /profile/:username/communities. F.39: the
 * profile header's "3 communities", once a tab.
 */
export default function ProfileCommunities() {
  const c = useColors();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { api, supabase, userId } = useSession();
  const key = `profile-communities-page:${username}`;
  const q = useCached<Loaded>(userId, key, async () => {
    const [profile, communities] = await Promise.all([profileByUsername(supabase, username), userCommunities(api, username)]);
    return { own: !!profile && profile.id === userId, communities };
  });
  useRevalidateOnFocus(userId, key, q.refresh);
  const empty = communitiesEmpty(!!q.data?.own, username);

  return (
    <Screen>
      <TopBar back title="Communities" search={false} />
      {q.data === undefined ? (
        q.error ? (
          <ErrorNote message="Couldn't load their communities." onRetry={() => void q.refresh()} />
        ) : (
          <Loading />
        )
      ) : (
        <FlatList
          data={q.data.communities}
          keyExtractor={(cm) => cm.id}
          contentContainerStyle={{ paddingBottom: 40 }}
          renderItem={({ item: cm }) => (
            <View style={{ borderTopWidth: 1, borderTopColor: c.rule }}>
              <CommunityRow
                community={{
                  name: cm.name,
                  displayName: cm.displayName,
                  description: cm.description,
                  avatarUrl: cm.avatarUrl,
                  memberCount: cm.memberCount,
                  detail: cm.role === "admin" ? "admin" : cm.role === "moderator" ? "moderator" : undefined,
                }}
              />
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              title={empty.title}
              action={q.data.own ? <Button label={empty.action!} kind="secondary" onPress={() => goToTab("/connect?tab=discover")} /> : undefined}
            />
          }
        />
      )}
    </Screen>
  );
}
