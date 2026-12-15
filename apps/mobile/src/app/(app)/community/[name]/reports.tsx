import { router } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import { communityAdmin } from "@/api/community-admin";
import { friendlyError } from "@/api/http";
import { ManagedScreen, useManagedCommunity, type Managed } from "@/components/ManagedCommunity";
import { useToast } from "@/components/toast";
import { Button, Card, EmptyState, ErrorNote, Field, Loading, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { SPACE } from "@/theme/tokens";
import { COMMUNITY_MOD_TEXT, type CommunityReport } from "@ostracon/shared/community-admin";

/**
 * A community's reports queue (GET /api/communities/:name/reports, F.28),
 * as the website's /connect/:name/moderation: open the post, resolve with
 * an optional note, or remove the post or comment.
 */
export default function CommunityReports() {
  const { head } = useManagedCommunity();
  return (
    <ManagedScreen title="Reports" head={head}>
      {(m) => <Queue managed={m} />}
    </ManagedScreen>
  );
}

function Queue({ managed }: { managed: Managed }) {
  const { api, userId } = useSession();
  const name = managed.community.name;
  const q = useCached(userId, `community-reports:${name}`, () => communityAdmin.reports(api, name), { maxAge: 0 });
  const [refreshing, setRefreshing] = useState(false);
  const title = managed.community.display_name ?? name;

  const drop = (r: CommunityReport) =>
    q.mutate((old) => (old ? { ...old, reports: old.reports.filter((x) => !(x.kind === r.kind && x.id === r.id)) } : old));

  if (!q.data) return q.error ? <ErrorNote message={friendlyError(q.error)} onRetry={() => q.refresh()} /> : <Loading />;
  return (
    <FlatList
      data={q.data.reports}
      keyExtractor={(r) => `${r.kind}-${r.id}`}
      contentContainerStyle={{ padding: SPACE.screen, gap: 12, paddingBottom: 48 }}
      ListHeaderComponent={
        <Txt variant="ui" tone="pencil">
          {COMMUNITY_MOD_TEXT.queueIntro(title)}
        </Txt>
      }
      ListEmptyComponent={<EmptyState title={COMMUNITY_MOD_TEXT.queueEmpty} />}
      renderItem={({ item }) => <ReportCard report={item} communityName={name} onDone={() => drop(item)} />}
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
  );
}

function ReportCard({ report, communityName, onDone }: { report: CommunityReport; communityName: string; onDone: () => void }) {
  const { api } = useSession();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "resolve" | "remove">(null);
  const isComment = !!report.commentId;
  const confirmText = isComment ? COMMUNITY_MOD_TEXT.removeCommentConfirm : COMMUNITY_MOD_TEXT.removePostConfirm;

  async function resolve() {
    setBusy("resolve");
    try {
      await communityAdmin.resolve(api, communityName, report.kind, report.id, note.trim() || undefined);
      haptics.success();
      toast(COMMUNITY_MOD_TEXT.resolved);
      onDone();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  function remove() {
    Alert.alert(confirmText.title, confirmText.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: confirmText.confirm,
        style: "destructive",
        onPress: async () => {
          setBusy("remove");
          try {
            if (isComment) await communityAdmin.removeComment(api, communityName, report.commentId!);
            else await communityAdmin.removePost(api, communityName, report.postId);
            haptics.success();
            toast(confirmText.done);
            onDone();
          } catch (e) {
            toast(friendlyError(e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Txt variant="uiStrong" style={{ flex: 1 }}>
          {report.title}
        </Txt>
        <Txt variant="meta">{report.createdAt ? new Date(report.createdAt).toLocaleDateString() : ""}</Txt>
      </View>
      <Txt variant="ui">{report.reason}</Txt>
      {report.details ? (
        <Txt variant="ui" tone="pencil" numberOfLines={4}>
          {report.details}
        </Txt>
      ) : null}
      <Txt variant="ui" tone="coral" accessibilityRole="link" onPress={() => router.push(`/post/${report.postId}`)}>
        {isComment ? "Open the post with this comment" : "Open the post"}
      </Txt>
      <Field placeholder={COMMUNITY_MOD_TEXT.notePlaceholder} value={note} onChangeText={setNote} maxLength={1000} />
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        <Button label={COMMUNITY_MOD_TEXT.resolve} kind="secondary" size="sm" loading={busy === "resolve"} disabled={!!busy} onPress={resolve} />
        <Button
          label={isComment ? COMMUNITY_MOD_TEXT.removeComment : COMMUNITY_MOD_TEXT.removePost}
          kind="danger"
          size="sm"
          loading={busy === "remove"}
          disabled={!!busy}
          onPress={remove}
        />
      </View>
    </Card>
  );
}
