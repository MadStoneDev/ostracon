import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { followList, profileByUsername } from "@/api/profiles";
import { PersonRow, type Person } from "@/components/PersonRow";
import { TopBar } from "@/components/TopBar";
import { EmptyState, Loading, Screen, Segmented } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

type Which = "followers" | "following";

/** Someone's followers and who they follow. */
export default function Followers() {
  const c = useColors();
  const params = useLocalSearchParams<{ username: string; tab?: string }>();
  const { supabase, userId } = useSession();
  const [which, setWhich] = useState<Which>(params.tab === "following" ? "following" : "followers");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [ownerName, setOwnerName] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPeople(null);
    profileByUsername(supabase, params.username).then(async (p) => {
      if (!p) return live && setPeople([]);
      if (live) setOwnerName(personName(p.display_name, p.username));
      const rows = await followList(supabase, p.id, which, userId);
      if (live)
        setPeople(rows.map((r) => ({ id: r.id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url, bio: r.bio, iFollow: r.iFollow, followsMe: r.followsMe, supporter: r.supporter })));
    });
    return () => {
      live = false;
    };
  }, [supabase, params.username, which, userId]);

  return (
    <Screen>
      <TopBar back title={ownerName ?? `@${params.username}`} search={false} />
      <View style={{ padding: SPACE.screen, paddingBottom: 8 }}>
        <Segmented
          options={[
            { value: "followers", label: "Followers" },
            { value: "following", label: "Following" },
          ]}
          value={which}
          onChange={setWhich}
        />
      </View>
      {people === null ? (
        <Loading />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <PersonRow person={item} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule, marginLeft: SPACE.screen + 56 }} />}
          ListEmptyComponent={<EmptyState title={which === "followers" ? "No followers yet" : "Not following anyone yet"} />}
        />
      )}
    </Screen>
  );
}
