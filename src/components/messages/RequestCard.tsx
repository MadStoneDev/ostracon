import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { acceptRequest, declineRequest, type InboxRequest } from "@/api/messages";
import { block } from "@/api/people";
import { haptics } from "@/lib/haptics";
import { inboxTime, messagePreview, personName, requestKindLine } from "@/lib/shared/inbox";
import { useSession } from "@/state/accounts";
import { useToast } from "../toast";
import { Avatar, Button, Card, Txt } from "../ui";

/** A message request or group invite: Accept, Decline, Report, Block. */
export function RequestCard({ request, onDone }: { request: InboxRequest; onDone: (accepted: boolean) => void }) {
  const { supabase, userId } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const from = request.from;

  async function run(fn: () => Promise<void>, accepted: boolean, message: string) {
    setBusy(true);
    try {
      await fn();
      haptics.success();
      toast(message);
      onDone(accepted);
    } catch {
      toast("Couldn't do that. Try again.");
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
          onPress={() => run(() => acceptRequest(supabase, userId, request.id), true, request.group ? "Joined the group" : "Accepted")}
        />
        <Button label="Decline" size="sm" kind="secondary" disabled={busy} onPress={() => run(() => declineRequest(supabase, userId, request.id), false, "Declined")} />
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
                          await block(supabase, userId, from.id);
                          await declineRequest(supabase, userId, request.id).catch(() => {});
                        },
                        false,
                        `Blocked @${from.username}`,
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
