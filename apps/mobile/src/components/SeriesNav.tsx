import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { threadsApi } from "@/api/appeals";
import { friendlyError } from "@/api/http";
import { IconChevronLeft, IconChevronRight, IconPlus } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Button, Icon, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { SERIES_TEXT, addPartLabel, seriesNavHeading, showsAddPart, type SeriesThread } from "@ostracon/shared/series";

/**
 * The thread around a post (the website's SeriesNav, F.28): "Part 2 · 5
 * posts", the thread's title opening its page, Follow thread, and the
 * previous and next parts. On your own latest part, a coral "Add part N"
 * (F.39), only for you. Nothing for posts that aren't part of a thread.
 */
export function SeriesNav({ postId, authorId, authorUsername }: { postId: string; authorId: string; authorUsername: string }) {
  const c = useColors();
  const { api, supabase, userId } = useSession();
  const toast = useToast();
  const q = useCached<SeriesThread | null>(userId, `post-thread:${postId}`, async () => {
    const { data } = await supabase.from("fragments").select("series_slug").eq("id", postId).maybeSingle();
    const slug = (data as { series_slug: string | null } | null)?.series_slug;
    if (!slug) return null;
    try {
      return await threadsApi.get(api, authorId, slug);
    } catch {
      return null;
    }
  });
  const [busy, setBusy] = useState(false);
  const thread = q.data;
  if (!thread) return null;
  const i = thread.parts.findIndex((p) => p.id === postId);
  const here = i >= 0 ? thread.parts[i] : null;
  const prev = i > 0 ? thread.parts[i - 1] : null;
  const next = i >= 0 && i < thread.parts.length - 1 ? thread.parts[i + 1] : null;
  const partTitle = (p: { title: string | null; position: number }) => p.title || `Part ${p.position}`;
  const addPart = showsAddPart({ viewerId: userId, authorId: thread.authorId, postId, orderedIds: thread.parts.map((p) => p.id) })
    ? thread.nextPart
    : null;

  async function toggleFollow() {
    if (!thread || thread.following === null) return;
    const on = !thread.following;
    setBusy(true);
    try {
      const r = await threadsApi.follow(api, thread.authorId, thread.slug, on);
      q.mutate((t) => (t ? { ...t, following: r.following } : t));
      haptics.selection();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginHorizontal: SPACE.screen, borderRadius: RADII.card, borderWidth: 1, borderColor: c.rule, backgroundColor: c.sheet, overflow: "hidden" }}>
      <Pressable
        onPress={() => router.push(`/profile/${authorUsername}/series/${thread.slug}`)}
        accessibilityRole="link"
        accessibilityHint={SERIES_TEXT.view}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: pressed ? c.sand : "transparent" })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label">{seriesNavHeading(here?.position ?? null, thread.parts.length)}</Txt>
          <Txt variant="uiStrong" numberOfLines={1}>
            {thread.title}
          </Txt>
        </View>
        <Txt variant="small" tone="coral">
          {SERIES_TEXT.view} →
        </Txt>
      </Pressable>
      {addPart ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.rule }}>
          <Button
            label={addPartLabel(addPart)}
            icon={IconPlus}
            kind="coral"
            size="sm"
            onPress={() => router.push(`/write?thread=${encodeURIComponent(thread.slug)}&part=${addPart}`)}
          />
        </View>
      ) : null}
      {thread.following !== null ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.rule }}>
          <Button
            label={thread.following ? SERIES_TEXT.following : SERIES_TEXT.follow}
            kind={thread.following ? "secondary" : "primary"}
            size="sm"
            loading={busy}
            onPress={toggleFollow}
          />
        </View>
      ) : null}
      {prev || next ? (
        <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: c.rule }}>
          <Pressable
            disabled={!prev}
            onPress={() => prev && router.push(`/post/${prev.id}`)}
            accessibilityRole="link"
            style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 52, paddingHorizontal: 12, backgroundColor: pressed && prev ? c.sand : "transparent" })}
          >
            {prev ? (
              <>
                <Icon icon={IconChevronLeft} size={16} tone="pencil" />
                <View style={{ flex: 1 }}>
                  <Txt variant="label">{SERIES_TEXT.previous}</Txt>
                  <Txt variant="small" numberOfLines={1}>
                    {partTitle(prev)}
                  </Txt>
                </View>
              </>
            ) : null}
          </Pressable>
          <View style={{ width: 1, backgroundColor: c.rule }} />
          <Pressable
            disabled={!next}
            onPress={() => next && router.push(`/post/${next.id}`)}
            accessibilityRole="link"
            style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 52, paddingHorizontal: 12, backgroundColor: pressed && next ? c.sand : "transparent" })}
          >
            {next ? (
              <>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Txt variant="label">{SERIES_TEXT.next}</Txt>
                  <Txt variant="small" numberOfLines={1}>
                    {partTitle(next)}
                  </Txt>
                </View>
                <Icon icon={IconChevronRight} size={16} tone="pencil" />
              </>
            ) : null}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
