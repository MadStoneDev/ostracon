import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { acceptRequest, declineRequest, type InboxRequest } from "@/api/messages";
import { block } from "@/api/people";
import { haptics } from "@/lib/haptics";
import { acceptedMessage, conversationRefusal, declinedMessage } from "@/lib/requests";
import { inboxTime, messagePreview, personName, requestKindLine } from "@ostracon/shared/inbox";
import { useSession } from "@/state/accounts";
import { useToast } from "../toast";
import { Avatar, Button, Card, Txt } from "../ui";

/** A message request or group invite: Accept, Decline, Report, Block. */
export function RequestCard({ request, onDone }: { request: InboxRequest; onDone: (accepted: boolean) => void }) {
  const { api } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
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

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar uri={from?.avatar_url} name={from?.username} size={40} />
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong">{request.group ? request.group.title?.trim() || "Group chat" : personName(from)}</Txt>
          <Txt variant="meta">
            {requestKindLine(request.group ? { inviter: from, memberCount: request.group.memberCount } : null)}
            {request.createdAt ? ` · ${inboxTime(request.createdAt)}` : ""}
          </Txt>
        </View>
      </View>
      {request.message ? <Txt variant="ui">{messagePreview(request.message)}</Txt> : null}
      {!request.group ? <Txt variant="meta">They can't see that you've read this until you accept.</Txt> : null}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button
          label="Accept"
          size="sm"
          disabled={busy}
          onPress={() => run(async () => acceptedMessage((await acceptRequest(api, request.id)).group), true, "accept")}
        />
        <Button
          label="Decline"
          size="sm"
          kind="secondary"
          disabled={busy}
          onPress={() => run(async () => declinedMessage((await declineRequest(api, request.id)).group), false, "decline")}
        />
        {from ? (
          <>
            <Button
              label="Report"
              size="sm"
              kind="ghost"
              onPress={() =>
                request.message
                  ? router.push({ pathname: "/report", params: { type: "message", targetId: request.message.id } })
                  : router.push({ pathname: "/report", params: { type: "user", targetId: from.id, label: `@${from.username}` } })
              }
            />
            <Button
              label="Block"
              size="sm"
              kind="ghost"
              onPress={() =>
                Alert.alert(`Block @${from.username}?`, "They won't be able to message you, and this request goes.", [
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
                          return `Blocked @${from.username}`;
                        },
                        false,
                        "block",
                      ),
                  },
                ])
              }
            />
          </>
        ) : null}
      </View>
    </Card>
  );
}
