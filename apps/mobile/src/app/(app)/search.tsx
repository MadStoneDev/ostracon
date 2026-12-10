import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { friendlyError } from "@/api/http";
import { search, type SearchResults } from "@/api/search";
import { CommunityRow } from "@/components/CommunityRow";
import { Highlight } from "@/components/Highlight";
import { IconChevronLeft, IconHash, IconSearch, IconX } from "@/components/icons";
import { PersonRow } from "@/components/PersonRow";
import { Chip, ChipRow, EmptyState, ErrorNote, Icon, IconButton, Loading, Screen, Txt } from "@/components/ui";
import { formatCount } from "@ostracon/shared/format-count";
import { SEARCH_TABS, normaliseQuery, parseSearchTab, type SearchTab } from "@ostracon/shared/search";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { useSession } from "@/state/accounts";
import { FRESH_MS, viewCache } from "@/state/cache";
import { isFresh } from "@ostracon/shared/view-cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

/** Search people, posts, stories, communities and tags. */
export default function Search() {
  const c = useColors();
  const { api, userId } = useSession();
  // Connect's "Search communities" opens it on Communities (?tab=communities).
  const params = useLocalSearchParams<{ tab?: string }>();
  const asked = params.tab ? parseSearchTab(params.tab) : null;
  // Opening search again: the last search and its results, at once (F.20).
  const [last] = useState(() => viewCache.get<{ text: string; tab: SearchTab }>(userId, "search:last")?.data);
  const [text, setText] = useState(last?.text ?? "");
  const [tab, setTab] = useState<SearchTab>(asked ?? last?.tab ?? "all");
  const [results, setResults] = useState<SearchResults | null>(() => {
    const q = normaliseQuery(last?.text ?? "");
    const t = asked ?? last?.tab ?? "all";
    return q ? (viewCache.get<SearchResults>(userId, `search:${t}:${q}`)?.data ?? null) : null;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const query = normaliseQuery(text);

  useEffect(() => {
    if (!query) {
      setResults(null);
      return;
    }
    const id = ++request.current;
    const key = `search:${tab}:${query}`;
    // A search already made shows straight away; a fresh one isn't sent again.
    const hit = viewCache.get<SearchResults>(userId, key);
    if (hit) setResults(hit.data);
    if (isFresh(hit, Date.now(), FRESH_MS)) return;
    const t = setTimeout(() => {
      setLoading(true);
      setError(null);
      viewCache.set(userId, "search:last", { text: query, tab });
      search(api, query, tab)
        .then((r) => {
          viewCache.set(userId, key, r);
          if (id === request.current) setResults(r);
        })
        .catch((e) => id === request.current && setError(friendlyError(e)))
        .finally(() => id === request.current && setLoading(false));
    }, hit ? 0 : 300);
    return () => clearTimeout(t);
  }, [query, tab, api, userId]);

  const show = (k: Exclude<SearchTab, "all">) => tab === "all" || tab === k;
  const nothing =
    results && !results.people.length && !results.posts.length && !results.stories.length && !results.communities.length && !results.tags.length;

  function heading(k: Exclude<SearchTab, "all">, label: string, count: number) {
    if (!count) return null;
    return (
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: SPACE.screen, paddingTop: 18, paddingBottom: 6 }}>
        <Txt variant="label">{label}</Txt>
        {tab === "all" && results?.more[k] ? (
          <Txt variant="small" tone="coral" onPress={() => setTab(k)} accessibilityRole="button">
            See all
          </Txt>
        ) : null}
      </View>
    );
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, height: 56, borderBottomWidth: 1, borderBottomColor: c.rule }}>
        <IconButton icon={IconChevronLeft} label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.sand, borderRadius: RADII.input, paddingHorizontal: 12, height: 40 }}>
          <Icon icon={IconSearch} size={18} tone="pencil" />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            placeholder="Search Ostracon"
            placeholderTextColor={c.pencil}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search"
            style={{ flex: 1, fontFamily: FONTS.sans, fontSize: 16, color: c.ink }}
          />
          {text ? <IconButton icon={IconX} label="Clear" size={18} onPress={() => setText("")} /> : null}
        </View>
      </View>
      <View style={{ paddingVertical: 8 }}>
        <ChipRow>
          {SEARCH_TABS.map((t) => (
            <Chip
              key={t.value}
              label={t.label}
              selected={tab === t.value}
              onPress={() => {
                setTab(t.value);
              }}
            />
          ))}
        </ChipRow>
      </View>
      <KeyboardScroll contentContainerStyle={{ paddingBottom: 40 }}>
        {!query ? (
          <EmptyState icon={IconSearch} title="Search people, posts, stories, communities and tags" />
        ) : error ? (
          <ErrorNote message={error} />
        ) : !results || (loading && nothing) ? (
          <Loading />
        ) : nothing ? (
          <EmptyState title={`Nothing found for "${query}"`} body="Try fewer or different words." />
        ) : (
          <>
            {show("people") ? heading("people", "People", results.people.length) : null}
            {show("people")
              ? results.people.map((p) => <PersonRow key={p.id} person={{ id: p.id, username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl, bio: p.bio, supporter: p.supporter }} showFollow={false} />)
              : null}
            {show("posts") ? heading("posts", "Posts", results.posts.length) : null}
            {show("posts")
              ? results.posts.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push(`/post/${p.id}`)}
                    accessibilityRole="link"
                    style={({ pressed }) => ({ paddingHorizontal: SPACE.screen, paddingVertical: 12, gap: 4, backgroundColor: pressed ? c.sand : "transparent" })}
                  >
                    <Txt variant="meta">{p.author ? personName(p.author.displayName, p.author.username) : "Anonymous"}</Txt>
                    {p.title ? <Highlight variant="uiStrong" text={p.title} query={query} /> : null}
                    {p.contentWarning ? (
                      <Txt variant="small" tone="pencil">
                        Content warning: {p.contentWarning}
                      </Txt>
                    ) : p.isNsfw ? (
                      <Txt variant="small" tone="pencil">
                        Marked sensitive
                      </Txt>
                    ) : (
                      <Highlight variant="small" text={p.excerpt} query={query} numberOfLines={3} />
                    )}
                  </Pressable>
                ))
              : null}
            {show("stories") ? heading("stories", "Stories", results.stories.length) : null}
            {show("stories")
              ? results.stories.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => router.push(`/story/${s.id}`)}
                    accessibilityRole="link"
                    style={({ pressed }) => ({ paddingHorizontal: SPACE.screen, paddingVertical: 12, gap: 3, backgroundColor: pressed ? c.sand : "transparent" })}
                  >
                    <Highlight text={s.title} query={query} style={{ fontFamily: FONTS.serifMedium, fontSize: 18 }} />
                    <Txt variant="meta">
                      {[s.author ? personName(s.author.displayName, s.author.username) : null, isStoryStatus(s.status) ? STORY_STATUS_LABELS[s.status] : null].filter(Boolean).join(" · ")}
                    </Txt>
                    {s.blurb ? <Highlight variant="small" text={s.blurb} query={query} numberOfLines={2} /> : null}
                  </Pressable>
                ))
              : null}
            {show("communities") ? heading("communities", "Communities", results.communities.length) : null}
            {show("communities")
              ? results.communities.map((x) => (
                  <CommunityRow key={x.id} community={{ name: x.name, displayName: x.displayName, description: x.description, avatarUrl: x.avatarUrl, memberCount: x.memberCount }} />
                ))
              : null}
            {show("tags") ? heading("tags", "Tags", results.tags.length) : null}
            {show("tags")
              ? results.tags.map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => router.push(`/tag/${t.slug}`)}
                    accessibilityRole="link"
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: SPACE.screen, paddingVertical: 12, backgroundColor: pressed ? c.sand : "transparent" })}
                  >
                    <Icon icon={IconHash} size={18} tone="pencil" />
                    <Highlight variant="ui" text={t.tag} query={query} style={{ flex: 1 }} />
                    <Txt variant="meta">{formatCount(t.usageCount)} posts</Txt>
                  </Pressable>
                ))
              : null}
          </>
        )}
      </KeyboardScroll>
    </Screen>
  );
}
