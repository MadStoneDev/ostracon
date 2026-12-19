import { goToTab } from "@/lib/nav";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { communityAdmin } from "@/api/community-admin";
import { friendlyError } from "@/api/http";
import { IconBan, IconChartBar, IconFlag, IconListDetails, IconSettings, IconTrash, IconUsers } from "@/components/icons";
import { ManagedScreen, forgetCommunity, useManagedCommunity } from "@/components/ManagedCommunity";
import { useToast } from "@/components/toast";
import { Avatar, Row, Section, Txt } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { COMMUNITY_MOD_TEXT } from "@ostracon/shared/community-admin";
import { joinTypeLabel, memberCountLabel } from "@ostracon/shared/community-rules";

/**
 * Manage a community (F.28): what the website's settings, moderation and
 * analytics pages have, for its owner, admins and moderators. Delete is
 * the owner's, as on the website.
 */
export default function ManageCommunity() {
  const { api, userId } = useSession();
  const toast = useToast();
  const { name, head } = useManagedCommunity();
  const [deleting, setDeleting] = useState(false);

  return (
    <ManagedScreen title={COMMUNITY_MOD_TEXT.manage} head={head}>
      {({ community, isOwner }) => {
        const title = community.display_name ?? community.name;
        const go = (path: string) => router.push(`/community/${name}/${path}` as never);
        function confirmDelete() {
          Alert.alert(COMMUNITY_MOD_TEXT.deleteTitle(title), COMMUNITY_MOD_TEXT.deleteBody, [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: async () => {
                setDeleting(true);
                try {
                  await communityAdmin.remove(api, community.name);
                  forgetCommunity(userId, community.name);
                  toast("Community deleted");
                  goToTab("/connect");
                } catch (e) {
                  toast(friendlyError(e));
                } finally {
                  setDeleting(false);
                }
              },
            },
          ]);
        }
        return (
          <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 20, paddingBottom: 48 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Avatar uri={community.avatar_url} name={title} size={48} square />
              <View style={{ flex: 1 }}>
                <Txt variant="title" numberOfLines={1}>
                  {title}
                </Txt>
                <Txt variant="meta">
                  {memberCountLabel(community.member_count)} · {joinTypeLabel(community.join_type)}
                </Txt>
              </View>
            </View>
            <Section title="Community">
              <Row icon={IconSettings} label="Settings" detail="Name, picture, banner, topic, who can join and post" link onPress={() => go("edit")} />
              <Row icon={IconListDetails} label="Rules" link onPress={() => go("rules")} />
            </Section>
            <Section title="People">
              <Row icon={IconUsers} label="Members and requests" detail="Approve or decline, roles, remove" link onPress={() => go("people")} />
              <Row icon={IconBan} label="Banned" link onPress={() => go("people?tab=bans")} />
            </Section>
            <Section title="Moderation">
              <Row icon={IconFlag} label="Reports" detail="Reported posts and comments" link onPress={() => go("reports")} />
              <Row icon={IconChartBar} label="Analytics" link onPress={() => go("analytics")} />
            </Section>
            <Section title="Danger zone" footer={isOwner ? COMMUNITY_MOD_TEXT.deleteBody : COMMUNITY_MOD_TEXT.deleteOwnerOnly}>
              <Row icon={IconTrash} label={deleting ? "Deleting…" : "Delete community"} tone="danger" onPress={isOwner && !deleting ? confirmDelete : undefined} />
            </Section>
          </ScrollView>
        );
      }}
    </ManagedScreen>
  );
}
