import { useState } from "react";
import { TextInput, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { IconSend, IconX } from "./icons";
import { Avatar, IconButton, Txt } from "./ui";

/**
 * The box at the bottom of a post or conversation. Your avatar sits on it and
 * the placeholder says who you're writing as ("Reply as @handle",
 * "Message as @handle"), so you always know which account is talking.
 */
export function ReplyBox({
  placeholder,
  anonymousAuthor,
  replyingTo,
  onCancelReply,
  onSend,
  disabled,
  disabledText,
  maxLength = 5000,
  leading,
}: {
  placeholder: string;
  anonymousAuthor?: boolean;
  replyingTo?: string | null;
  onCancelReply?: () => void;
  onSend: (text: string) => Promise<boolean>;
  disabled?: boolean;
  disabledText?: string;
  maxLength?: number;
  leading?: React.ReactNode;
}) {
  const c = useColors();
  const { current } = useAccounts();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    haptics.light();
    const ok = await onSend(value);
    setBusy(false);
    if (ok) setText("");
  }

  if (disabled) {
    return (
      <View style={{ padding: SPACE.screen, borderTopWidth: 1, borderTopColor: c.rule, backgroundColor: c.sheet }}>
        <Txt variant="meta" style={{ textAlign: "center" }}>
          {disabledText}
        </Txt>
      </View>
    );
  }

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.rule, backgroundColor: c.sheet, paddingHorizontal: 12, paddingVertical: 8, gap: 6 }}>
      {replyingTo ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 4 }}>
          <Txt variant="meta" style={{ flex: 1 }} numberOfLines={1}>
            Replying to {replyingTo}
          </Txt>
          <IconButton icon={IconX} label="Cancel reply" size={16} tone="pencil" onPress={onCancelReply} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        {leading}
        <View style={{ paddingBottom: 6 }}>
          <Avatar uri={anonymousAuthor ? null : current?.avatarUrl} name={anonymousAuthor ? "A" : current?.username} size={32} />
        </View>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={c.pencil}
          selectionColor={c.coral}
          multiline
          maxLength={maxLength}
          accessibilityLabel={placeholder}
          style={{
            flex: 1,
            minHeight: 44,
            maxHeight: 140,
            borderRadius: RADII.input,
            borderWidth: 1,
            borderColor: c.ruleStrong,
            backgroundColor: c.paper,
            paddingHorizontal: 12,
            paddingTop: 11,
            paddingBottom: 11,
            fontFamily: FONTS.sans,
            fontSize: 15,
            color: c.ink,
          }}
        />
        <IconButton icon={IconSend} label={placeholder.replace(/^Message as|^Reply as/, "Send as")} tone={text.trim() ? "coral" : "pencil"} onPress={send} />
      </View>
    </View>
  );
}
