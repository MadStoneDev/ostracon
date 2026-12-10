import { useState } from "react";
import { TextInput, View } from "react-native";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { IconX } from "./icons";
import { MentionSuggestions, useMentions } from "./MentionSuggestions";
import { Avatar, IconButton, SendButton, Txt } from "./ui";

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
  autoFocus,
  mentions,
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
  /** Opened from a post's "Reply": the keyboard comes up at once. */
  autoFocus?: boolean;
  /** @-autocomplete (comments; not in messages). */
  mentions?: boolean;
}) {
  const c = useColors();
  const { current } = useAccounts();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  // Set only just after picking a person, to put the cursor after the name.
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined);
  const suggest = useMentions(mentions ? text : "", selection);

  async function send() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    haptics.light();
    const ok = await onSend(value);
    setBusy(false);
    if (ok) {
      setText("");
      setSelection(null);
    }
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
      <MentionSuggestions
        people={suggest.people}
        onPick={(person) => {
          const next = suggest.pick(person);
          if (!next) return;
          setText(next.text);
          setSelection(next.selection);
          setForced(next.selection);
        }}
      />
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        {/* The send button is a coral circle on every reply and chat box (F.21). */}
        {leading}
        <View style={{ paddingBottom: 6 }}>
          <Avatar uri={anonymousAuthor ? null : current?.avatarUrl} name={anonymousAuthor ? "A" : current?.username} size={32} />
        </View>
        <TextInput
          autoFocus={autoFocus}
          value={text}
          onChangeText={setText}
          selection={forced}
          onSelectionChange={
            mentions
              ? (e) => {
                  setSelection(e.nativeEvent.selection);
                  setForced(undefined);
                }
              : undefined
          }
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
            // Rounded like the boards' reply fields (PostDetail, Conversation).
            borderRadius: 22,
            borderWidth: 1,
            borderColor: c.ruleStrong,
            backgroundColor: c.paper,
            paddingHorizontal: 14,
            paddingTop: 11,
            paddingBottom: 11,
            fontFamily: FONTS.sans,
            fontSize: 15,
            color: c.ink,
          }}
        />
        <SendButton
          label={/^(Message|Reply) as/.test(placeholder) ? placeholder.replace(/^Message as|^Reply as/, "Send as") : "Send"}
          ready={!!text.trim()}
          busy={busy}
          onPress={send}
        />
      </View>
    </View>
  );
}
