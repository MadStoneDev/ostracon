import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import { communityAdmin, communityPeople, type BanRow, type MemberRow, type RequestRow } from "@/api/community-admin";
import { friendlyError } from "@/api/http";
import { IconBan, IconCrown, IconShield, IconUserMinus, IconUsers } from "@/components/icons";
import { ManagedScreen, forgetCommunity, useManagedCommunity, type Managed } from "@/components/ManagedCommunity";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, ErrorNote, Field, Loading, Sheet, TabStrip, Txt, type MenuItem } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { COMMUNITY_MOD_TEXT, COMMUNITY_ROLE_LABELS, isCommunityRole, memberActions } from "@ostracon/shared/community-admin";
import { personName } from "@ostracon/shared/display-name";

type Tab = "requests" | "members" | "bans";
const TABS: readonly { value: Tab; label: string }[] = [
  { value: "requests", label: "Requests" },
  { value: "members", label: "Members" },
  { value: "bans", label: "Banned" },
];

/**
 * A community's people (F.28), as the website's settings page: join
 * requests to approve or decline, members (roles, remove, ban, make owner)
 * and bans to lift. Who may do what is memberActions, the routes' rules.
 */
export default function CommunityPeople() {
  const { head } = useManagedCommunity();
  return (
    <ManagedScreen title="People" head={head}>
      {(m) => <People managed={m} refreshManaged={() => void head.refresh()} />}
    </ManagedScreen>
  );
}

function People({ managed, refreshManaged }: { managed: Managed; refreshManaged: () => void }) {
  const { community, role } = managed;
  const c = useColors();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { api, supabase, userId } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(params.tab === "bans" ? "bans" : params.tab === "members" ? "members" : "requests");
  const [menuFor, setMenuFor] = useState<MemberRow | null>(null);
  const [banning, setBanning] = useState<MemberRow | null>(null);
  const [banReason, setBanReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const q = useCached(userId, `community-people:${community.id}`, () => communityPeople(supabase, community.id), { maxAge: 0 });

  const name = community.name;
  const who = (p: { username: string; display_name: string | null } | null) => (p ? personName(p.display_name, p.username) : "Someone");

  async function run(id: string, task: () => Promise<unknown>, done: string) {
    setBusyId(id);
    try {
      await task();
      haptics.success();
      toast(done);
      forgetCommunity(userId, name);
      await q.refresh();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusyId(null);
    }
  }

  function confirm(title: string, body: string, label: string, onOk: () => void) {
    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      { text: label, style: "destructive", onPress: onOk },
    ]);
  }

  function menuItems(m: MemberRow): MenuItem[] {
    const can = memberActions({ viewerId: userId, viewerRole: role, ownerId: community.created_by, targetId: m.userId, targetRole: m.role });
    const name2 = who(m.profile);
    const items: MenuItem[] = [];
    if (m.profile) items.push({ label: "View profile", icon: IconUsers, onPress: () => router.push(`/profile/${m.profile!.username}`) });
    for (const r of can.roles) {
      items.push({
        label: r === "member" ? "Make a member (no role)" : `Make ${COMMUNITY_ROLE_LABELS[r].toLowerCase()}`,
        icon: IconShield,
        onPress: () => run(m.userId, () => communityAdmin.setRole(api, name, m.userId, r), `${name2} is now ${r === "admin" ? "an" : "a"} ${COMMUNITY_ROLE_LABELS[r].toLowerCase()}`),
      });
    }
    if (can.transfer) {
      items.push({
        label: "Make owner",
        icon: IconCrown,
        onPress: () =>
          confirm(COMMUNITY_MOD_TEXT.transferTitle(name2), COMMUNITY_MOD_TEXT.transferBody, "Make owner", () =>
            run(m.userId, () => communityAdmin.transfer(api, name, m.userId), `${name2} is the owner now`).then(refreshManaged),
          ),
      });
    }
    if (can.remove) {
      items.push({
        label: "Remove from community",
        icon: IconUserMinus,
        destructive: true,
        onPress: () =>
          confirm(`Remove ${name2}?`, "They can join again later (or ask to, if joining needs approval).", "Remove", () =>
            run(m.userId, () => communityAdmin.removeMember(api, name, m.userId), `${name2} removed`),
          ),
      });
    }
    if (can.ban) {
      items.push({
        label: "Ban",
        icon: IconBan,
        destructive: true,
        onPress: () => {
          setBanReason("");
          setBanning(m);
        },
      });
    }
    return items;
  }

  const data = q.data;
  const rows: (RequestRow | MemberRow | BanRow)[] = !data ? [] : tab === "requests" ? data.requests : tab === "members" ? data.members : data.bans;

  function personLine(profile: { username: string; display_name: string | null; avatar_url: string | null } | null, sub: string | null, right?: React.ReactNode, onPress?: () => void) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.rule }}>
        <Avatar uri={profile?.avatar_url} name={profile?.username ?? "?"} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="uiStrong" numberOfLines={1} onPress={onPress}>
            {who(profile)}
          </Txt>
          {sub ? (
            <Txt variant="meta" numberOfLines={2}>
              {sub}
            </Txt>
          ) : null}
        </View>
        {right}
      </View>
    );
  }

  function renderRow(row: RequestRow | MemberRow | BanRow) {
    if (tab === "requests") {
      const r = row as RequestRow;
      const busy = busyId === r.userId;
      return personLine(
        r.profile,
        r.profile?.bio || (r.profile ? `@${r.profile.username}` : null),
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Button label="Decline" kind="ghost" size="sm" disabled={busy} onPress={() => run(r.userId, () => communityAdmin.answerRequest(api, name, r.userId, false), "Request declined")} />
          <Button label="Approve" size="sm" loading={busy} onPress={() => run(r.userId, () => communityAdmin.answerRequest(api, name, r.userId, true), `${who(r.profile)} joined`)} />
        </View>,
        r.profile ? () => router.push(`/profile/${r.profile!.username}`) : undefined,
      );
    }
    if (tab === "members") {
      const m = row as MemberRow;
      const label = m.userId === community.created_by ? "Owner" : isCommunityRole(m.role) ? COMMUNITY_ROLE_LABELS[m.role] : "Member";
      const actions = menuItems(m);
      return personLine(
        m.profile,
        m.profile ? `@${m.profile.username} · ${label}` : label,
        actions.length > 1 ? <Button label="Manage" kind="secondary" size="sm" loading={busyId === m.userId} onPress={() => setMenuFor(m)} /> : null,
        m.profile ? () => router.push(`/profile/${m.profile!.username}`) : undefined,
      );
    }
    const b = row as BanRow;
    return personLine(
      b.profile,
      [b.bannedAt ? `Banned ${new Date(b.bannedAt).toLocaleDateString()}` : "Banned", b.reason].filter(Boolean).join(" · "),
      <Button label="Unban" kind="secondary" size="sm" loading={busyId === b.userId} onPress={() => run(b.userId, () => communityAdmin.unban(api, name, b.userId), `${who(b.profile)} unbanned`)} />,
    );
  }

  const counts = data ? { requests: data.requests.length, members: data.members.length, bans: data.bans.length } : null;

  return (
    <View style={{ flex: 1 }}>
      <TabStrip options={TABS.map((t) => ({ ...t, label: counts ? `${t.label} (${counts[t.value]})` : t.label }))} value={tab} onChange={setTab} />
      {!data ? (
        q.error ? (
          <ErrorNote message="Couldn't load people." onRetry={() => q.refresh()} />
        ) : (
          <Loading />
        )
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.userId}
          renderItem={({ item }) => renderRow(item)}
          contentContainerStyle={{ paddingHorizontal: SPACE.screen, paddingBottom: 48 }}
          ListEmptyComponent={
            <EmptyState title={tab === "requests" ? COMMUNITY_MOD_TEXT.noRequests : tab === "bans" ? COMMUNITY_MOD_TEXT.noBans : "No members yet."} />
          }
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
      <ActionMenu open={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? who(menuFor.profile) : undefined} items={menuFor ? menuItems(menuFor) : []} />
      <Sheet open={!!banning} onClose={() => setBanning(null)} title={banning ? `Ban ${who(banning.profile)}?` : undefined}>
        <View style={{ gap: 14, padding: SPACE.screen }}>
          <Txt variant="ui" tone="pencil">
            They're removed and can't join or ask to join again until you unban them.
          </Txt>
          <Field label="Reason (optional)" value={banReason} onChangeText={setBanReason} maxLength={500} multiline />
          <Button
            label="Ban"
            kind="danger"
            full
            loading={!!banning && busyId === banning.userId}
            onPress={() => {
              const target = banning!;
              setBanning(null);
              void run(target.userId, () => communityAdmin.ban(api, name, target.userId, banReason), `${who(target.profile)} banned`);
            }}
          />
        </View>
      </Sheet>
    </View>
  );
}
