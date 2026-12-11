import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { acceptRequest, declineRequest, type InboxRequest } from "@/api/messages";
import { block } from "@/api/people";
import { haptics } from "@/lib/haptics";
import { acceptedMessage, conversationRefusal, declinedMessage } from "@/lib/requests";
import { INBOX_WORDS, blockConfirm, declineConfirm, messagePreview, personName, requestKindLine } from "@ostracon/shared/inbox";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII, TOUCH } from "@/theme/tokens";
import { IconBan, IconFlag, IconMessageReport } from "../icons";
import { useToast } from "../toast";
import { ActionMenu, Avatar, Button, Card, Icon, PressScale, Txt, type MenuItem } from "../ui";

/** A message request or group invite (Inbox.dc.html): Accept, Decline, and a report-or-block menu. */
export function RequestCard({ request, onDone }: { request: InboxRequest; onDone: (accepted: boolean) => void }) {
  const { api } = useSession();
  const toast = useToast();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const from = request.from;

  /**
   * Run Accept, Decline or Block-and-decline. `fn` answers with the toast
   * (from the route's `group`). A refusal that means the request is gone
   * drops the card; "already accepted" opens the chat.
   */
  async function run(fn: () => Promise<string>, accepted: boolean, action: "accept" | "decline" | "block") {
    setBusy(true);
    try {
      const message = await fn();
      haptics.success();
      toast(message);
      onDone(accepted);
    } catch (e) {
      // Block's own refusals (from /api/users/:id/block) keep the general wording.
      const refusal = e instanceof ApiError && action !== "block" ? conversationRefusal(action, e.status, e.body) : null;
      toast(refusal ? refusal.message : friendlyError(e));
      if (refusal?.settle === "gone") onDone(false);
      else if (refusal?.settle === "accepted") onDone(true);
    } finally {
      setBusy(false);
    }
  }

  const name = personName(from);
  const isGroup = !!request.group;

  const decline = () => {
    const confirm = declineConfirm(isGroup, from?.username);
    Alert.alert(confirm.title, confirm.body, [
      { text: "Cancel", style: "cancel" },
      { text: "Decline", onPress: () => run(async () => declinedMessage((await declineRequest(api, request.id)).group), false, "decline") },
    ]);
  };

  const confirmBlock = () => {
    if (!from) return;
    const confirm = blockConfirm(name, true);
    Alert.alert(confirm.title, confirm.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () =>
          run(
            async () => {
              await block(api, from.id);
              // Blocking is what matters; the request may already be gone (404).
              await declineRequest(api, request.id).catch(() => undefined);
              return `Blocked ${name}`;
            },
            false,
            "block",
          ),
      },
    ]);
  };

  const menuItems: MenuItem[] = from
    ? [
        ...(request.message
          ? [{ label: "Report this message", icon: IconMessageReport, onPress: () => router.push({ pathname: "/report", params: { type: "message", targetId: request.message!.id } }) }]
          : []),
        { label: `Report ${name}`, icon: IconFlag, onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: from.id, label: name } }) },
        // After the menu has closed: iOS won't present an alert over a sheet that's still dismissing.
        { label: `Block ${name}`, icon: IconBan, destructive: true, onPress: () => setTimeout(confirmBlock, 400) },
      ]
    : [];

  return (
    <Card style={{ gap: 10, padding: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar uri={isGroup ? null : from?.avatar_url} name={isGroup ? request.group?.title?.trim() || "Group chat" : from?.username} size={40} />
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong" numberOfLines={1}>
            {isGroup ? request.group?.title?.trim() || "Group chat" : name}
          </Txt>
          <Txt variant="meta" numberOfLines={1}>
            {isGroup ? requestKindLine({ inviter: from, memberCount: request.group!.memberCount }) : INBOX_WORDS.messageRequest}
          </Txt>
        </View>
      </View>
      <Txt variant="ui">{isGroup ? INBOX_WORDS.groupInviteBody : request.message ? messagePreview(request.message) : INBOX_WORDS.noMessageYet}</Txt>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          label="Accept"
          disabled={busy}
          style={{ flex: 1 }}
          onPress={() => run(async () => acceptedMessage((await acceptRequest(api, request.id)).group), true, "accept")}
        />
        <Button label="Decline" kind="secondary" disabled={busy} style={{ flex: 1 }} onPress={decline} />
        {from ? (
          <PressScale
            onPress={busy ? undefined : () => setMenu(true)}
            accessibilityRole="button"
            accessibilityLabel="Report or block"
            accessibilityState={{ disabled: busy }}
            style={{ width: TOUCH, height: TOUCH, borderRadius: RADII.pill, borderWidth: 1, borderColor: c.ruleStrong, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}
          >
            <Icon icon={IconFlag} size={18} />
          </PressScale>
        ) : null}
      </View>
      <ActionMenu open={menu} onClose={() => setMenu(false)} items={menuItems} />
    </Card>
  );
}
