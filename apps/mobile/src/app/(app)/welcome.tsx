import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { communitiesApi } from "@/api/communities";
import { friendlyError } from "@/api/http";
import { follow, unfollow } from "@/api/people";
import { postsApi } from "@/api/posts";
import { welcomeApi } from "@/api/welcome";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, ErrorNote, Loading, PressScale, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { viewCache } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";
import type { FeedTab } from "@ostracon/shared/feeds";
import {
  WELCOME_COMMUNITIES_LABEL,
  WELCOME_EMPTY,
  WELCOME_INTRO,
  WELCOME_PEOPLE_LABEL,
  WELCOME_SKIP,
  welcomeCommunityMeta,
  welcomeDoneLabel,
  welcomeJoinLabel,
  welcomePersonMeta,
  welcomeTitle,
  type WelcomeData,
} from "@ostracon/shared/welcome";

type JoinState = "none" | "joined" | "requested";

/**
 * First run (Welcome.dc.html), opened once after profile setup: a few
 * active communities to join and people to follow, then "Go to your feed"
 * (or "Go to Discover" with nothing picked) or "Skip for now". Recorded as
 * shown (POST /api/welcome) as soon as it opens, so it's once per account.
 */
export default function Welcome() {
  const { api, userId } = useSession();
  const c = useColors();
  const toast = useToast();
  const [data, setData] = useState<WelcomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joins, setJoins] = useState<Record<string, JoinState>>({});
  const [follows, setFollows] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  function load() {
    setError(null);
    welcomeApi
      .load(api)
      .then(setData)
      .catch((e) => setError(friendlyError(e)));
  }
  useEffect(() => {
    load();
    welcomeApi.markShown(api).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const picked = Object.values(joins).filter((s) => s !== "none").length + Object.values(follows).filter(Boolean).length;

  /** The feed was loaded before anything was followed: load it again (the bottom nav leaves this screen too). */
  function forgetFeed() {
    for (const k of viewCache.keys(userId)) if (k.startsWith("feed:")) viewCache.delete(userId, k);
  }

  /** Back to the feed, on Following (something picked) or Discover; Skip leaves the tab alone. */
  function leave(tab: FeedTab | null) {
    forgetFeed();
    if (tab) {
      viewCache.set(userId, "feed-tab", tab);
      postsApi.putTab(api, tab).catch(() => {});
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function toggleJoin(name: string, id: string) {
    if (busy) return;
    const state = joins[id] ?? "none";
    setBusy(id);
    try {
      const r = state === "none" ? await communitiesApi.join(api, name) : await communitiesApi.leave(api, name);
      haptics.selection();
      forgetFeed();
      setJoins((j) => ({ ...j, [id]: r.status === "joined" ? "joined" : r.status === "requested" ? "requested" : "none" }));
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function toggleFollow(id: string) {
    if (busy) return;
    const on = !!follows[id];
    setBusy(id);
    try {
      await (on ? unfollow(api, id) : follow(api, id));
      haptics.selection();
      forgetFeed();
      setFollows((f) => ({ ...f, [id]: !on }));
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <TopBar title="Welcome" divider={false} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 14 }}>
        <Txt accessibilityRole="header" style={{ fontFamily: FONTS.serifMedium, fontSize: 30, lineHeight: 36, color: c.ink }}>
          {welcomeTitle(data?.name ?? "")}
        </Txt>
        <Txt variant="ui" tone="pencil">
          {WELCOME_INTRO}
        </Txt>

        {error ? <ErrorNote message={error} onRetry={load} /> : null}
        {!data && !error ? <Loading /> : null}
        {data && data.communities.length === 0 && data.people.length === 0 ? (
          <Txt variant="ui" tone="pencil">
            {WELCOME_EMPTY}
          </Txt>
        ) : null}

        {data && data.communities.length > 0 ? (
          <>
            <Txt variant="label" style={{ paddingTop: 6 }}>
              {WELCOME_COMMUNITIES_LABEL}
            </Txt>
            {data.communities.map((m) => {
              const state = joins[m.id] ?? "none";
              return (
                <View
                  key={m.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    padding: 12,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: c.rule,
                    backgroundColor: c.sheet,
                  }}
                >
                  <Avatar uri={m.avatarUrl} name={m.displayName} size={46} square />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="uiStrong" numberOfLines={1} style={{ fontFamily: FONTS.sansSemibold }}>
                      {m.displayName}
                    </Txt>
                    <Txt variant="meta">{welcomeCommunityMeta(m)}</Txt>
                  </View>
                  <PickButton
                    on={state !== "none"}
                    busy={busy === m.id}
                    label={welcomeJoinLabel(m.joinType, state)}
                    a11y={`${welcomeJoinLabel(m.joinType, state)} ${m.displayName}`}
                    onPress={() => toggleJoin(m.name, m.id)}
                  />
                </View>
              );
            })}
          </>
        ) : null}

        {data && data.people.length > 0 ? (
          <>
            <Txt variant="label" style={{ paddingTop: 6 }}>
              {WELCOME_PEOPLE_LABEL}
            </Txt>
            {data.people.map((p) => {
              const name = personName(p.displayName, p.username);
              const on = !!follows[p.id];
              return (
                <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 4 }}>
                  <Avatar uri={p.avatarUrl} name={p.displayName || p.username} size={44} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="uiStrong" numberOfLines={1} style={{ fontFamily: FONTS.sansSemibold }}>
                      {name}
                    </Txt>
                    <Txt variant="meta" numberOfLines={1}>
                      {welcomePersonMeta(p)}
                    </Txt>
                  </View>
                  <PickButton
                    on={on}
                    busy={busy === p.id}
                    label={on ? "Following" : "Follow"}
                    a11y={`${on ? "Following" : "Follow"} ${name}`}
                    onPress={() => toggleFollow(p.id)}
                  />
                </View>
              );
            })}
          </>
        ) : null}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 12,
          borderTopWidth: 1,
          borderTopColor: c.rule,
          backgroundColor: c.sheet,
          gap: 6,
        }}
      >
        <PressScale
          onPress={() => leave(picked > 0 ? "following" : "discover")}
          accessibilityRole="button"
          style={{ height: 50, borderRadius: RADII.pill, backgroundColor: c.coral, alignItems: "center", justifyContent: "center" }}
        >
          <Txt variant="uiStrong" tone="onCoral">
            {welcomeDoneLabel(picked)}
          </Txt>
        </PressScale>
        <PressScale onPress={() => leave(null)} accessibilityRole="button" style={{ alignSelf: "center", padding: 8 }}>
          <Txt variant="small" tone="pencil">
            {WELCOME_SKIP}
          </Txt>
        </PressScale>
      </View>
    </Screen>
  );
}

function PickButton({ on, busy, label, a11y, onPress }: { on: boolean; busy: boolean; label: string; a11y: string; onPress: () => void }) {
  const c = useColors();
  return (
    <PressScale
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: on, busy }}
      hitSlop={4}
      style={{
        height: 36,
        paddingHorizontal: 14,
        borderRadius: RADII.pill,
        borderWidth: 1,
        borderColor: on ? c.ruleStrong : c.coral,
        backgroundColor: on ? "transparent" : c.coral,
        justifyContent: "center",
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, color: on ? c.pencil : c.onCoral }}>
        {label}
      </Txt>
    </PressScale>
  );
}
