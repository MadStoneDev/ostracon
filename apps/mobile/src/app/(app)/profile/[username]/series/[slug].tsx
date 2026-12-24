import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { threadsApi } from "@/api/appeals";
import { ApiError, friendlyError } from "@/api/http";
import { profileByUsername } from "@/api/profiles";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, Button, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";
import { SERIES_TEXT, addPartLabel, seriesPartsLabel, showsAddPart, type SeriesThread } from "@ostracon/shared/series";
import { IconPlus } from "@/components/icons";

type Loaded = { author: { id: string; username: string; display_name: string | null; avatar_url: string | null }; thread: SeriesThread } | null;

/**
 * A profile's quick thread (GET /api/users/:id/series/:slug, F.28), as the
 * website's /profile/:username/series/:slug: its title, who wrote it,
 * Follow thread, and its parts in order. Your own thread ends with a coral
 * "Add part N" under its latest part (F.39), only for you.
 */
export default function ThreadScreen() {
  const c = useColors();
  const { username, slug } = useLocalSearchParams<{ username: string; slug: string }>();
  const { api, supabase, userId } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const q = useCached<Loaded>(userId, `thread:${username}:${slug}`, async () => {
    const author = await profileByUsername(supabase, username);
    if (!author) return null;
    try {
      return { author, thread: await threadsApi.get(api, author.id, slug) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  });

  async function toggleFollow(t: SeriesThread) {
    if (t.following === null) return;
    setBusy(true);
    try {
      const r = await threadsApi.follow(api, t.authorId, t.slug, !t.following);
      q.mutate((d) => (d ? { ...d, thread: { ...d.thread, following: r.following } } : d));
      haptics.selection();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const data = q.data;
  const parts = data?.thread.parts ?? [];
  const latest = parts[parts.length - 1];
  const addPart =
    data && latest && showsAddPart({ viewerId: userId, authorId: data.thread.authorId, postId: latest.id, orderedIds: parts.map((p) => p.id) })
      ? data.thread.nextPart
      : null;
  return (
    <Screen>
      <TopBar back title={SERIES_TEXT.kicker} search={false} />
      {data === undefined ? (
        q.error ? (
          <ErrorNote message={friendlyError(q.error)} onRetry={() => q.refresh()} />
        ) : (
          <Loading />
        )
      ) : data === null ? (
        <EmptyState title={SERIES_TEXT.missing} />
      ) : (
        <FlatList
          data={data.thread.parts}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: SPACE.screen, gap: 10, paddingBottom: 48 }}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 8 }}>
              <Txt variant="label">{SERIES_TEXT.kicker}</Txt>
              <Txt variant="display" accessibilityRole="header">
                {data.thread.title}
              </Txt>
              <Pressable
                onPress={() => router.push(`/profile/${data.author.username}`)}
                accessibilityRole="link"
                style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
              >
                <Avatar uri={data.author.avatar_url} name={data.author.username} size={28} />
                <Txt variant="ui">{personName(data.author.display_name, data.author.username)}</Txt>
              </Pressable>
              <Txt variant="meta">
                {seriesPartsLabel(data.thread.parts.length)} · {data.thread.totalMinutes} min read
              </Txt>
              {data.thread.following !== null ? (
                <Button
                  label={data.thread.following ? SERIES_TEXT.following : SERIES_TEXT.follow}
                  kind={data.thread.following ? "secondary" : "primary"}
                  size="sm"
                  loading={busy}
                  onPress={() => toggleFollow(data.thread)}
                />
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/post/${item.id}`)}
              accessibilityRole="link"
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: 12,
                padding: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: c.rule,
                backgroundColor: pressed ? c.sand : c.sheet,
              })}
            >
              <Txt variant="title" tone="pencil" style={{ width: 28 }}>
                {item.position}
              </Txt>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt variant="uiStrong" numberOfLines={2}>
                  {item.title || `Part ${item.position}`}
                </Txt>
                {item.isNsfw ? null : item.preview ? (
                  <Txt variant="ui" tone="pencil" numberOfLines={3}>
                    {item.preview}
                  </Txt>
                ) : null}
                <Txt variant="meta">
                  {item.minutes} min read
                  {item.publishedAt ? ` · ${new Date(item.publishedAt).toLocaleDateString()}` : ""}
                  {item.isNsfw ? " · NSFW" : ""}
                </Txt>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={<EmptyState title={SERIES_TEXT.missing} />}
          ListFooterComponent={
            addPart ? (
              <View style={{ alignItems: "flex-end", paddingTop: 4 }}>
                <Button
                  label={addPartLabel(addPart)}
                  icon={IconPlus}
                  kind="coral"
                  size="sm"
                  onPress={() => router.push(`/write?thread=${encodeURIComponent(data!.thread.slug)}&part=${addPart}`)}
                />
              </View>
            ) : undefined
          }
        />
      )}
    </Screen>
  );
}
