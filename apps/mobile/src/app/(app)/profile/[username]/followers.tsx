import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, TextInput, View } from "react-native";
import { followList, profileByUsername, relationship } from "@/api/profiles";
import { IconSearch } from "@/components/icons";
import { PersonRow, type Person } from "@/components/PersonRow";
import { TopBar } from "@/components/TopBar";
import { EmptyState, ErrorNote, Icon, Loading, Screen, TabStrip, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { bioPlainText } from "@ostracon/shared/bio";
import { formatCount } from "@ostracon/shared/format-count";
import { FOLLOW_LIST_LIMIT, FOLLOW_LIST_LIMIT_NOTE, followListEmpty, followTabLabel } from "@ostracon/shared/profile-copy";

type Which = "followers" | "following";

/**
 * Someone's followers and who they follow (Followers.dc.html): the @handle,
 * underline tabs with the counts, a search field, then the people.
 */
export default function Followers() {
  const c = useColors();
  const params = useLocalSearchParams<{ username: string; tab?: string }>();
  const { supabase, userId } = useSession();
  const [which, setWhich] = useState<Which>(params.tab === "following" ? "following" : "followers");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [owner, setOwner] = useState<{ id: string; followers: number; following: number } | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setPeople(null);
    setError(false);
    (async () => {
      const p = await profileByUsername(supabase, params.username);
      if (!p) return live && setPeople([]);
      const [rows, rel] = await Promise.all([followList(supabase, p.id, which), relationship(supabase, userId, p.id)]);
      if (!live) return;
      setOwner({ id: p.id, followers: rel.followers, following: rel.followingCount });
      setPeople(
        rows.map((r) => ({
          id: r.id,
          username: r.username,
          displayName: r.display_name,
          avatarUrl: r.avatar_url,
          bio: r.bio,
          iFollow: r.iFollow,
          followsMe: r.followsMe,
          supporter: r.supporter,
          profileColour: r.profileColour,
          verified: !!r.is_verified,
        })),
      );
    })().catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [supabase, params.username, which, userId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const shown = useMemo(() => {
    const q = query.trim().replace(/^@/, "").toLowerCase();
    if (!people || !q) return people;
    return people.filter(
      (p) => p.username.toLowerCase().includes(q) || (p.displayName ?? "").toLowerCase().includes(q) || bioPlainText(p.bio ?? null).toLowerCase().includes(q),
    );
  }, [people, query]);

  const own = owner?.id === userId;
  const total = owner ? (which === "followers" ? owner.followers : owner.following) : 0;
  const label = (w: Which) => {
    const n = owner ? (w === "followers" ? owner.followers : owner.following) : null;
    return n === null ? (w === "followers" ? "Followers" : "Following") : followTabLabel(w, formatCount(n), n);
  };

  return (
    <Screen>
      <TopBar back title={`@${params.username}`} search={false} divider={false} />
      <TabStrip
        fill
        options={[
          { value: "followers" as const, label: label("followers") },
          { value: "following" as const, label: label("following") },
        ]}
        value={which}
        onChange={setWhich}
      />
      <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 12, paddingBottom: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            height: 46,
            paddingHorizontal: 14,
            borderRadius: RADII.input,
            borderWidth: 1,
            borderColor: c.rule,
            backgroundColor: c.sheet,
          }}
        >
          <Icon icon={IconSearch} size={18} tone="pencil" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search people"
            placeholderTextColor={c.pencil}
            accessibilityLabel="Search people"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={{ flex: 1, height: "100%", color: c.ink, fontFamily: FONTS.sans, fontSize: 15 }}
          />
        </View>
      </View>
      {error ? (
        <ErrorNote message="Couldn't load this list." onRetry={retry} />
      ) : shown === null ? (
        <Loading />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <PersonRow person={item} showHandle />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule, marginLeft: SPACE.screen + 56 }} />}
          ListEmptyComponent={
            <EmptyState title={people && people.length > 0 ? `No one matches “${query.trim()}”.` : followListEmpty(which, own, params.username)} />
          }
          ListFooterComponent={
            total > FOLLOW_LIST_LIMIT && !query.trim() ? (
              <Txt variant="meta" style={{ padding: SPACE.screen, textAlign: "center" }}>
                {FOLLOW_LIST_LIMIT_NOTE}
              </Txt>
            ) : undefined
          }
        />
      )}
    </Screen>
  );
}
