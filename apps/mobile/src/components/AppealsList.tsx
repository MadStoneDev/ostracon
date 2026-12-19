import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { appealsApi } from "@/api/appeals";
import { friendlyError } from "@/api/http";
import { openContact } from "@/lib/open";
import { Button, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { APPEAL_TEXT, decisionStatusLabel, type AppealDecision } from "@ostracon/shared/appeals";

/**
 * Appeals (GET /api/appeals, F.28), as the website's /appeal: the
 * decisions about your account and posts, each opening its appeal form.
 * Suspended and banned accounts reach it from the restricted screen
 * (src/app/appeal), everyone else from Settings (src/app/(app)/appeals).
 */
export function AppealsList({ base, header }: { base: "/appeal" | "/appeals"; header: ReactNode }) {
  const c = useColors();
  const { api, userId } = useSession();
  const q = useCached(userId, "appeals", () => appealsApi.list(api), { maxAge: 0 });
  const [refreshing, setRefreshing] = useState(false);
  const status = q.data?.accountStatus;
  const restricted = status === "suspended" || status === "banned";

  return (
    <Screen>
      {header}
      {!q.data ? (
        q.error ? (
          <ErrorNote message={friendlyError(q.error)} onRetry={() => q.refresh()} />
        ) : (
          <Loading />
        )
      ) : (
        <FlatList<AppealDecision>
          data={q.data.decisions}
          keyExtractor={(d) => `${d.type}-${d.id}`}
          contentContainerStyle={{ padding: SPACE.screen, gap: 10, paddingBottom: 48 }}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 6 }}>
              <Txt variant="ui" tone="pencil">
                {restricted ? APPEAL_TEXT.restrictedIntro(status!) : APPEAL_TEXT.intro}
              </Txt>
              {restricted ? (
                <Button label={APPEAL_TEXT.contactSupport} kind="secondary" size="sm" onPress={openContact} />
              ) : null}
            </View>
          }
          ListEmptyComponent={<EmptyState title={APPEAL_TEXT.none} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`${base}/${item.type}/${item.id}` as never)}
              accessibilityRole="link"
              style={({ pressed }) => ({
                gap: 4,
                padding: 14,
                borderRadius: RADII.card,
                borderWidth: 1,
                borderColor: c.rule,
                backgroundColor: pressed ? c.sand : c.sheet,
              })}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Txt variant="uiStrong" numberOfLines={2} style={{ flex: 1 }}>
                  {item.label}
                </Txt>
                <Txt variant="meta">{decisionStatusLabel(item.status)}</Txt>
              </View>
              {item.detail ? (
                <Txt variant="ui" tone="pencil" numberOfLines={2}>
                  {item.detail}
                </Txt>
              ) : null}
              {item.resolvedAt ? <Txt variant="meta">{new Date(item.resolvedAt).toLocaleDateString()}</Txt> : null}
            </Pressable>
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                q.refresh().finally(() => setRefreshing(false));
              }}
            />
          }
        />
      )}
    </Screen>
  );
}
