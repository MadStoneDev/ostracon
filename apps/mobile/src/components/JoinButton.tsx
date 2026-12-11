import { useState } from "react";
import { Alert } from "react-native";
import { communitiesApi } from "@/api/communities";
import { friendlyError } from "@/api/http";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { COMMUNITY_TEXT, JOIN_STATE_LABELS, needsApproval, type JoinState } from "@ostracon/shared/community-rules";
import { useSession } from "@/state/accounts";

/**
 * Join / Request / Joined / Requested (Connect.dc.html, Community.dc.html),
 * as on the website (apps/web/src/components/communities/join-button.tsx):
 * coral to join or ask; outlined once you're in or waiting. Joined asks
 * before leaving (the creator can't leave here); Requested withdraws.
 */
export function JoinButton({
  community,
  state,
  onChange,
  size = "sm",
}: {
  community: { name: string; display_name: string | null; join_type: string | null; created_by: string | null };
  state: JoinState;
  onChange: (next: JoinState) => void;
  size?: "sm" | "md";
}) {
  const { api, userId } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const name = community.display_name ?? community.name;

  async function call(method: "join" | "leave") {
    setBusy(true);
    haptics.selection();
    try {
      if (method === "join") {
        const r = await communitiesApi.join(api, community.name);
        onChange(r.status === "joined" ? "joined" : "requested");
        toast(r.status === "joined" ? COMMUNITY_TEXT.joined(name) : COMMUNITY_TEXT.requestSent);
      } else {
        await communitiesApi.leave(api, community.name);
        onChange(needsApproval(community.join_type) ? "request" : "join");
        toast(state === "requested" ? COMMUNITY_TEXT.requestWithdrawn : COMMUNITY_TEXT.left(name));
      }
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function onPress() {
    if (busy) return;
    if (state === "joined") {
      if (community.created_by === userId) {
        toast(COMMUNITY_TEXT.creatorCantLeave);
        return;
      }
      Alert.alert(COMMUNITY_TEXT.leaveTitle(name), COMMUNITY_TEXT.leaveBody, [
        { text: "Cancel", style: "cancel" },
        { text: COMMUNITY_TEXT.leaveConfirm, style: "destructive", onPress: () => void call("leave") },
      ]);
    } else if (state === "requested") {
      void call("leave");
    } else {
      void call("join");
    }
  }

  const active = state === "join" || state === "request";
  return (
    <Button
      label={JOIN_STATE_LABELS[state]}
      kind={active ? "coral" : "secondary"}
      size={size === "md" ? "md" : "sm"}
      loading={busy}
      accessibilityLabel={`${JOIN_STATE_LABELS[state]} ${name}`}
      onPress={onPress}
    />
  );
}
