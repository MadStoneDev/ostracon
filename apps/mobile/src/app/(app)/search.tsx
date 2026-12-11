import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { friendlyError } from "@/api/http";
import { search, type SearchResults } from "@/api/search";
import { CommunityRow } from "@/components/CommunityRow";
import { Highlight } from "@/components/Highlight";
import { IconBook, IconChevronLeft, IconHash, IconSearch, IconX } from "@/components/icons";
import { PersonRow } from "@/components/PersonRow";
import { Chip, ChipRow, ErrorNote, Icon, IconButton, Loading, Screen, Txt } from "@/components/ui";
import { Image } from "expo-image";
import { formatCount } from "@ostracon/shared/format-count";
import {
  SEARCH_PLACEHOLDER,
  SEARCH_PRIVACY_NOTE,
  SEARCH_PROMPT,
  SEARCH_TABS,
  nothingFound,
  normaliseQuery,
  parseSearchTab,
  type SearchTab,
} from "@ostracon/shared/search";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { useSession } from "@/state/accounts";
import { FRESH_MS, viewCache } from "@/state/cache";
import { isFresh } from "@ostracon/shared/view-cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

/** Search (Search.dc.html): people, posts, stories, communities and tags. */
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

  // Story and post results are cards (Search.dc.html).
  const card = { marginHorizontal: SPACE.screen, marginBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: c.rule, overflow: "hidden" as const };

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
      {/* Search.dc.html: the box (a bordered field), then the chips. Back, since search is pushed on top. */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 6, paddingRight: SPACE.screen, paddingTop: 8 }}>
        <IconButton icon={IconChevronLeft} label="Back" onPress={() => router.back()} />
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: c.sheet,
            borderWidth: 1,
            borderColor: c.ruleStrong,
            borderRadius: RADII.input,
            paddingLeft: 14,
            paddingRight: 2,
            height: 48,
          }}
        >
          <Icon icon={IconSearch} size={18} tone="pencil" />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            placeholder={SEARCH_PLACEHOLDER}
            placeholderTextColor={c.pencil}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search Ostracon"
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
          <Txt variant="ui" tone="pencil" style={{ textAlign: "center", paddingVertical: 40, paddingHorizontal: SPACE.screen }}>
            {SEARCH_PROMPT}
          </Txt>
        ) : error ? (
          <ErrorNote message={error} />
        ) : !results || (loading && nothing) ? (
          <Loading />
        ) : nothing ? (
          <Txt variant="ui" tone="pencil" style={{ textAlign: "center", paddingVertical: 40, paddingHorizontal: SPACE.screen }}>
            {nothingFound(query, tab)}
          </Txt>
        ) : (
          <>
            {/* The order on All: Stories, Posts, People, Communities, Tags (as the web). */}
            {show("stories") ? heading("stories", "Stories", results.stories.length) : null}
            {show("stories")
              ? results.stories.map((s) => {
                  const status = isStoryStatus(s.status) ? STORY_STATUS_LABELS[s.status].toLowerCase() : s.status;
                  const by = s.author ? personName(s.author.displayName, s.author.username) : null;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => router.push(`/story/${s.id}`)}
                      accessibilityRole="link"
                      style={({ pressed }) => [card, { flexDirection: "row", gap: 12, padding: 12, backgroundColor: pressed ? c.sand : c.sheet }]}
                    >
                      {s.coverUrl ? (
                        <Image source={{ uri: s.coverUrl }} style={{ width: 52, height: 70, borderRadius: 8 }} contentFit="cover" accessibilityIgnoresInvertColors />
                      ) : (
                        <View style={{ width: 52, height: 70, borderRadius: 8, backgroundColor: c.sand, alignItems: "center", justifyContent: "center" }}>
                          <Icon icon={IconBook} size={22} tone="pencil" />
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 3 }}>
                        <Highlight text={s.title} query={query} style={{ fontFamily: FONTS.serif, fontSize: 17, lineHeight: 21 }} />
                        <Txt variant="meta">{[by, `${s.chapters} ${s.chapters === 1 ? "chapter" : "chapters"}`, status].filter(Boolean).join(" · ")}</Txt>
                        {s.blurb ? <Highlight variant="small" tone="pencil" text={s.blurb} query={query} numberOfLines={2} /> : null}
                      </View>
                    </Pressable>
                  );
                })
              : null}
            {show("posts") ? heading("posts", "Posts", results.posts.length) : null}
            {show("posts")
              ? results.posts.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push(`/post/${p.id}`)}
                    accessibilityRole="link"
                    style={({ pressed }) => [card, { padding: 14, gap: 6, backgroundColor: pressed ? c.sand : c.sheet }]}
                  >
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      <Txt variant="meta">
                        {[p.author ? personName(p.author.displayName, p.author.username) : "Anonymous", shortDate(p.publishedAt)].filter(Boolean).join(" · ")}
                      </Txt>
                      {p.contentWarning ? (
                        <View accessibilityLabel={`Content warning: ${p.contentWarning}`} style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADII.pill, backgroundColor: c.sand }}>
                          <Txt variant="meta">CW · {p.contentWarning}</Txt>
                        </View>
                      ) : null}
                      {p.isNsfw ? (
                        <View accessibilityLabel="Not safe for work" style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADII.pill, backgroundColor: c.ink }}>
                          <Txt variant="meta" tone="paper">
                            NSFW
                          </Txt>
                        </View>
                      ) : null}
                    </View>
                    {p.title ? <Highlight variant="uiStrong" text={p.title} query={query} /> : null}
                    {/* A post behind a content warning doesn't show its words here. */}
                    {p.contentWarning ? (
                      <Txt variant="ui" tone="pencil">
                        Open the post to read it.
                      </Txt>
                    ) : (
                      <Highlight text={p.excerpt} query={query} numberOfLines={4} style={{ fontFamily: FONTS.serif, fontSize: 17, lineHeight: 25 }} />
                    )}
                  </Pressable>
                ))
              : null}
            {show("people") ? heading("people", "People", results.people.length) : null}
            {show("people")
              ? results.people.map((p) => <PersonRow key={p.id} person={{ id: p.id, username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl, bio: p.bio, supporter: p.supporter }} showFollow={false} />)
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
        {query ? (
          <Txt variant="meta" style={{ paddingHorizontal: SPACE.screen, paddingTop: 16, lineHeight: 18 }}>
            {SEARCH_PRIVACY_NOTE}
          </Txt>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3 Dec", as the web's search rows. */
function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
