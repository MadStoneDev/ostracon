import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Platform, Pressable, TextInput, View } from "react-native";
import { KeyboardAvoid } from "@/components/Keyboard";
import { ConversationError, messagesApi, startConversation } from "@/api/messages";
import { ApiError, friendlyError } from "@/api/http";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconCheck, IconX } from "@/components/icons";
import { useSwipeDown } from "@/components/useSwipeDown";
import { Avatar, Button, ErrorNote, Icon, IconButton, Screen, SendButton, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { closeScreen } from "@/lib/nav";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { personName } from "@ostracon/shared/display-name";
import { newMessageHeading, suggestedPeople, togglePick } from "@ostracon/shared/inbox";
import { MAX_MESSAGE_LENGTH } from "@ostracon/shared/message-rules";
import { ilikePattern, normaliseQuery } from "@ostracon/shared/search";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

type P = { id: string; username: string; display_name: string | null; avatar_url: string | null };

const PERSON = "id, username, display_name, avatar_url";

/**
 * New message (NewMessage.dc.html): a full-screen modal like Write. X, "New
 * message" (or "New group" with two or more people) and send; "To" with the
 * picked people as chips and a search; suggested people (who you follow);
 * a group name from two people; the first message at the bottom. The main
 * button opens it while you're in Messages.
 */
export default function NewMessage() {
  const c = useColors();
  const { to } = useLocalSearchParams<{ to?: string }>();
  const { api, supabase, userId, account } = useSession();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<P[] | null>(null);
  const [suggested, setSuggested] = useState<P[]>([]);
  const [picked, setPicked] = useState<P[]>([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The first message had self-harm language: the help lines, then the chat.
  const [crisis, setCrisis] = useState<{ id: string; sent: boolean } | null>(null);
  // Android has no swipe-down for modal screens; iOS closes them natively.
  const swipe = useSwipeDown(closeScreen, Platform.OS === "android");

  useEffect(() => {
    if (!to) return;
    supabase
      .from("profiles")
      .select(PERSON)
      .eq("username", to)
      .neq("id", userId)
      .maybeSingle()
      .then(({ data }) => data && setPicked([data as P]));
  }, [to, supabase, userId]);

  // Suggested: the people you follow.
  useEffect(() => {
    let live = true;
    (async () => {
      const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", userId).limit(40);
      const ids = (follows ?? []).map((f: { following_id: string }) => f.following_id).filter((id) => id !== ANONYMOUS_USER_ID);
      if (!ids.length) return;
      const { data } = await supabase.from("profiles").select(PERSON).in("id", ids).order("username").limit(40);
      if (live) setSuggested(suggestedPeople([(data ?? []) as P[]]));
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [supabase, userId]);

  useEffect(() => {
    const query = normaliseQuery(q).replace(/^@/, "");
    if (!query) {
      setFound(null);
      return;
    }
    const t = setTimeout(async () => {
      const pattern = ilikePattern(query);
      const { data } = await supabase
        .from("profiles")
        .select(PERSON)
        .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
        .neq("id", userId)
        .neq("id", ANONYMOUS_USER_ID)
        .order("username")
        .limit(20);
      setFound((data ?? []) as P[]);
    }, 250);
    return () => clearTimeout(t);
  }, [q, supabase, userId]);

  function toggle(p: P) {
    haptics.selection();
    setError(null);
    setPicked((list) => togglePick(list, p));
  }

  async function send() {
    if (!picked.length || busy) return;
    setBusy(true);
    setError(null);
    let id: string;
    try {
      id = await startConversation(api, userId, picked.map((p) => p.id), title.trim() || null);
    } catch (e) {
      setError(e instanceof ConversationError ? e.message : friendlyError(e));
      setBusy(false);
      return;
    }
    const first = text.trim();
    if (first) {
      try {
        const r = await messagesApi.send(api, id, { content: first, messageType: "text" });
        if (r.showCrisisResources) {
          setCrisis({ id, sent: true });
          setBusy(false);
          return;
        }
      } catch (e) {
        if (e instanceof ApiError && e.body.showCrisisResources) {
          setCrisis({ id, sent: false });
          setBusy(false);
          return;
        }
        // The conversation is there; the message box there says what went wrong.
      }
    }
    haptics.light();
    router.replace(`/messages/${id}`);
  }

  const heading = newMessageHeading(picked.length);
  const rows = found ?? suggested;
  const searching = found !== null;

  return (
    <Screen edges={["top", "bottom"]} style={{ backgroundColor: c.sheet }}>
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, height: 60, borderBottomWidth: 1, borderBottomColor: c.sand }}
      >
        <IconButton icon={IconX} label="Close" onPress={() => closeScreen("/messages")} />
        <View style={{ flex: 1, alignItems: "center" }}>
          <Txt variant="uiStrong" accessibilityRole="header" style={{ fontFamily: FONTS.sansSemibold, fontSize: 16 }}>
            {heading}
          </Txt>
        </View>
        <SendButton label={picked.length > 1 ? "Start the group" : "Send"} ready={picked.length > 0} busy={busy} onPress={send} />
      </View>
      {crisis ? (
        <View style={{ padding: SPACE.screen, gap: 16 }}>
          <CrisisPanel context="message" sent={crisis.sent} />
          <Button label="Open the conversation" kind="secondary" onPress={() => router.replace(`/messages/${crisis.id}`)} />
        </View>
      ) : (
      <KeyboardAvoid>
        {/* To: the picked people as chips, then the search. */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            minHeight: 56,
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderBottomColor: c.sand,
          }}
        >
          <Txt variant="ui" tone="pencil" style={{ fontSize: 14 }}>
            To
          </Txt>
          {picked.map((p) => {
            const name = personName(p.display_name, p.username);
            return (
              <Pressable
                key={p.id}
                onPress={() => toggle(p)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${name}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  height: 34,
                  paddingLeft: 4,
                  paddingRight: 8,
                  borderRadius: RADII.pill,
                  backgroundColor: c.coralTint,
                }}
              >
                <Avatar uri={p.avatar_url} name={p.username} size={26} />
                <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, color: c.ink }}>
                  {name}
                </Txt>
                <Icon icon={IconX} size={14} />
              </Pressable>
            );
          })}
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus={!to}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Search people"
            placeholderTextColor={c.pencil}
            accessibilityLabel="Search people"
            style={{ flex: 1, minWidth: 120, height: 36, fontFamily: FONTS.sans, fontSize: 15, color: c.ink }}
          />
        </View>
        {picked.length > 1 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: c.sand,
            }}
          >
            <Txt variant="ui" tone="pencil" style={{ fontSize: 14 }}>
              Group name
            </Txt>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={80}
              placeholder="Optional"
              placeholderTextColor={c.pencil}
              accessibilityLabel="Group name"
              style={{ flex: 1, height: 36, fontFamily: FONTS.sans, fontSize: 15, color: c.ink }}
            />
          </View>
        ) : null}
        {error ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <ErrorNote message={error} />
          </View>
        ) : null}
        <FlatList
          data={rows}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12 }}
          ListHeaderComponent={
            rows.length ? (
              <Txt variant="label" style={{ paddingHorizontal: 8, paddingTop: 10, paddingBottom: 6 }}>
                {searching ? "People" : "Suggested"}
              </Txt>
            ) : undefined
          }
          ListEmptyComponent={
            searching ? (
              <Txt variant="meta" style={{ padding: 8 }}>
                No one by that name.
              </Txt>
            ) : undefined
          }
          renderItem={({ item }) => {
            const on = picked.some((x) => x.id === item.id);
            return (
              <Pressable
                onPress={() => toggle(item)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 58,
                  paddingHorizontal: 8,
                  borderRadius: 12,
                  backgroundColor: pressed ? c.sand : "transparent",
                })}
              >
                <Avatar uri={item.avatar_url} name={item.username} size={40} />
                <Txt variant="uiStrong" style={{ flex: 1 }} numberOfLines={1}>
                  {personName(item.display_name, item.username)}
                </Txt>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: on ? c.coral : "transparent",
                    borderWidth: on ? 0 : 1,
                    borderColor: c.rule,
                  }}
                >
                  {on ? <Icon icon={IconCheck} size={16} tone="onCoral" /> : null}
                </View>
              </Pressable>
            );
          }}
          ListFooterComponent={
            <Txt variant="meta" style={{ paddingHorizontal: 8, paddingTop: 12, lineHeight: 18 }}>
              People who don&apos;t follow you get it as a request. Pick more than one to start a group; each person accepts
              their own invite.
            </Txt>
          }
        />
        {/* The first message, at the bottom (above the keyboard). */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 10,
            borderTopWidth: 1,
            borderTopColor: c.rule,
            backgroundColor: c.sheet,
          }}
        >
          <Avatar uri={account.avatarUrl} name={account.username} size={36} />
          <TextInput
            value={text}
            onChangeText={setText}
            maxLength={MAX_MESSAGE_LENGTH}
            multiline
            placeholder={`Message as @${account.username}`}
            placeholderTextColor={c.pencil}
            accessibilityLabel={`First message, as @${account.username}`}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              paddingHorizontal: 14,
              paddingTop: 11,
              paddingBottom: 11,
              borderWidth: 1,
              borderColor: c.ruleStrong,
              borderRadius: 22,
              fontFamily: FONTS.sans,
              fontSize: 15,
              color: c.ink,
            }}
          />
        </View>
      </KeyboardAvoid>
      )}
    </Screen>
  );
}
