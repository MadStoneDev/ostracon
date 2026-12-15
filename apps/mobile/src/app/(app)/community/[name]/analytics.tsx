import { router } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { useState } from "react";
import { communityAdmin } from "@/api/community-admin";
import { friendlyError } from "@/api/http";
import { ManagedScreen, useManagedCommunity, type Managed } from "@/components/ManagedCommunity";
import { Card, ErrorNote, Loading, Row, Section, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { SPACE } from "@/theme/tokens";
import { postsLabel } from "@ostracon/shared/community-admin";

/** A community's numbers (GET /api/communities/:name/analytics, F.28), as the website's analytics page. */
export default function CommunityAnalyticsScreen() {
  const { head } = useManagedCommunity();
  return (
    <ManagedScreen title="Analytics" head={head}>
      {(m) => <Numbers managed={m} />}
    </ManagedScreen>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1, gap: 4 }}>
      <Txt variant="label">{label}</Txt>
      <Txt variant="display">{value}</Txt>
      {sub ? <Txt variant="meta">{sub}</Txt> : null}
    </Card>
  );
}

function Numbers({ managed }: { managed: Managed }) {
  const { api, userId } = useSession();
  const name = managed.community.name;
  const q = useCached(userId, `community-analytics:${name}`, () => communityAdmin.analytics(api, name));
  const [refreshing, setRefreshing] = useState(false);
  if (!q.data) return q.error ? <ErrorNote message={friendlyError(q.error)} onRetry={() => q.refresh()} /> : <Loading />;
  const a = q.data.analytics;
  return (
    <ScrollView
      contentContainerStyle={{ padding: SPACE.screen, gap: 20, paddingBottom: 48 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            q.refresh().finally(() => setRefreshing(false));
          }}
        />
      }
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Stat label="Members" value={a.members} sub={`+${a.newMembers30d} this month`} />
        <Stat label="Posts" value={a.posts} />
        <Stat label="Reactions" value={a.reactions} />
        <Stat label="Comments" value={a.comments} />
        <Stat label="Engagement rate" value={a.engagementRate} sub="Reactions and comments per post" />
      </View>
      <Section title="Top contributors">
        {a.topContributors.length === 0 ? (
          <Row label="No posts yet" />
        ) : (
          a.topContributors.map((t, i) => (
            <Row
              key={t.userId}
              label={`${i + 1}. ${t.name}`}
              value={postsLabel(t.posts)}
              link={!!t.username}
              onPress={t.username ? () => router.push(`/profile/${t.username}`) : undefined}
            />
          ))
        )}
      </Section>
    </ScrollView>
  );
}
