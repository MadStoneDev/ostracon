import { memo } from "react";
import { Pressable, View } from "react-native";
import type { Message } from "@/api/messages";
import { TappableImage } from "@/components/ImageViewer";
import { MESSAGE_REACTIONS, type MessageReactionCount, type MessageReactionKey } from "@ostracon/shared/message-reactions";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { REACTION_ICONS } from "../ReactionBar";
import { Avatar, Icon, PressScale, Txt } from "../ui";
import { VoiceNote } from "./VoiceNote";
import { personName } from "@ostracon/shared/display-name";

/** One message. Long-press for reactions, report and delete. */
export const MessageBubble = memo(function MessageBubble({
  message,
  mine,
  sender,
  showSender,
  showAvatar,
  group,
  reactions,
  onLongPress,
  onReact,
  time,
}: {
  message: Message;
  mine: boolean;
  sender: { username: string; displayName?: string | null; avatarUrl: string | null } | null;
  showSender: boolean;
  showAvatar: boolean;
  /** In a group their messages carry the sender's avatar; in a 1:1 chat they don't (Conversation.dc.html). */
  group: boolean;
  reactions: MessageReactionCount[];
  onLongPress: () => void;
  onReact: (key: MessageReactionKey) => void;
  time: string | null;
}) {
  const c = useColors();
  const deleted = !!message.is_deleted;
  const media = !deleted && (message.message_type === "image" || message.message_type === "gif") && message.media_url;
  const label = deleted
    ? "Message deleted"
    : message.message_type === "image"
      ? `Photo${message.content ? `: ${message.content}` : ""}`
      : message.message_type === "gif"
        ? "GIF"
        : message.message_type === "voice"
          ? "Voice message"
          : (message.content ?? "");

  return (
    <View style={{ flexDirection: "row", justifyContent: mine ? "flex-end" : "flex-start", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, marginTop: showSender || showAvatar ? 6 : 2 }}>
      {!mine && group ? <View style={{ width: 28 }}>{showAvatar ? <Avatar uri={sender?.avatarUrl} name={sender?.username} size={28} /> : null}</View> : null}
      <View style={{ maxWidth: "78%", alignItems: mine ? "flex-end" : "flex-start", gap: 3 }}>
        {showSender && !mine && sender ? <Txt variant="meta">{personName(sender.displayName, sender.username)}</Txt> : null}
        <Pressable
          onLongPress={deleted ? undefined : onLongPress}
          delayLongPress={300}
          accessibilityRole="text"
          accessibilityLabel={`${mine ? "You" : sender ? personName(sender.displayName, sender.username) : "Someone"}: ${label}${time ? `, ${time}` : ""}`}
          accessibilityHint={deleted ? undefined : "Long-press for reactions and more"}
          accessibilityActions={deleted ? undefined : [{ name: "longpress", label: "Reactions and more" }]}
          onAccessibilityAction={() => onLongPress()}
          style={{
            backgroundColor: deleted ? "transparent" : mine ? c.coralTint : c.sheet,
            borderWidth: 1,
            // Yours: coral at half strength, as the web (Conversation.dc.html).
            borderColor: mine && !deleted ? `${c.coral}80` : c.rule,
            // 18px corners, the one by the sender's side at 6px.
            borderRadius: 18,
            borderBottomRightRadius: mine ? 6 : 18,
            borderBottomLeftRadius: mine ? 18 : 6,
            paddingHorizontal: media ? 4 : 14,
            paddingVertical: media ? 4 : 9,
          }}
        >
          {deleted ? (
            <Txt variant="small" tone="pencil" style={{ fontStyle: "italic" }}>
              Message deleted
            </Txt>
          ) : media ? (
            <View style={{ gap: 6 }}>
              {/* Tap to open full screen; "ALT" when it has alt text (F.23). */}
              <TappableImage
                uri={message.media_url!}
                alt={message.media_alt}
                label={message.message_type === "gif" ? "GIF" : "Photo"}
                autoplay
                onLongPress={onLongPress}
                style={{ width: 220, height: 220, borderRadius: RADII.card - 4, backgroundColor: c.sand, overflow: "hidden" }}
              />
              {message.content ? (
                <Txt variant="ui" style={{ paddingHorizontal: 10, paddingBottom: 4 }}>
                  {message.content}
                </Txt>
              ) : null}
            </View>
          ) : message.message_type === "voice" && message.media_url ? (
            <VoiceNote uri={message.media_url} mine={mine} />
          ) : (
            <Txt variant="ui" selectable>
              {message.content}
            </Txt>
          )}
        </Pressable>
        {reactions.length ? (
          <View style={{ flexDirection: "row", gap: 4 }}>
            {reactions.map((r) => {
              const def = MESSAGE_REACTIONS.find((d) => d.key === r.key)!;
              return (
                <PressScale
                  key={r.key}
                  onPress={() => onReact(r.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: r.mine }}
                  accessibilityLabel={`${def.label}, ${r.count}${r.mine ? ", yours. Tap to remove" : ""}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 3,
                    paddingHorizontal: 8,
                    height: 26,
                    borderRadius: 13,
                    borderWidth: 1,
                    borderColor: r.mine ? c.coral : c.rule,
                    backgroundColor: r.mine ? c.coralTint : c.paper,
                  }}
                >
                  <Icon icon={REACTION_ICONS[def.icon]} size={14} tone={r.mine ? "coral" : "pencil"} />
                  <Txt variant="meta">{r.count}</Txt>
                </PressScale>
              );
            })}
          </View>
        ) : null}
        {time ? <Txt variant="meta">{time}</Txt> : null}
      </View>
    </View>
  );
});
