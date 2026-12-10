import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { KeyboardAvoid } from "@/components/Keyboard";
import { ConversationError, startConversation } from "@/api/messages";
import { friendlyError } from "@/api/http";
import { IconX } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Avatar, Button, Chip, ChipRow, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { ilikePattern, normaliseQuery } from "@ostracon/shared/search";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

type P = { id: string; username: string; display_name: string | null; avatar_url: string | null };

const MAX_GROUP = 10;

/** Start a chat with one person, or a group with several. */
export default function NewConversation() {
  const c = useColors();
  const { to } = useLocalSearchParams<{ to?: string }>();
  const { api, supabase, userId } = useSession();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<P[]>([]);
  const [picked, setPicked] = useState<P[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!to) return;
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .eq("username", to)
      .maybeSingle()
      .then(({ data }) => data && setPicked([data as P]));
  }, [to, supabase]);

  useEffect(() => {
    const query = normaliseQuery(q).replace(/^@/, "");
    if (!query) {
      setFound([]);
      return;
    }
    const t = setTimeout(async () => {
      const pattern = ilikePattern(query);
      const { data } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url")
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
    setPicked((list) => (list.some((x) => x.id === p.id) ? list.filter((x) => x.id !== p.id) : list.length >= MAX_GROUP ? list : [...list, p]));
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const id = await startConversation(api, userId, picked.map((p) => p.id), title.trim() || null);
      router.replace(`/messages/${id}`);
    } catch (e) {
      setError(e instanceof ConversationError ? e.message : friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar back title="New message" search={false} />
      <KeyboardAvoid>
      <View style={{ padding: SPACE.screen, gap: 10 }}>
        {picked.length ? (
          <ChipRow>
            {picked.map((p) => (
              <Chip key={p.id} label={personName(p.display_name, p.username)} icon={IconX} selected onPress={() => toggle(p)} />
            ))}
          </ChipRow>
        ) : null}
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus={!to}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Search for people"
          placeholderTextColor={c.pencil}
          accessibilityLabel="Search for people"
          style={{ height: 44, borderRadius: RADII.input, borderWidth: 1, borderColor: c.rule, paddingHorizontal: 12, fontFamily: FONTS.sans, fontSize: 16, color: c.ink }}
        />
        {picked.length > 1 ? <Field label="Group name (optional)" value={title} onChangeText={setTitle} maxLength={80} /> : null}
        {error ? <ErrorNote message={error} /> : null}
        <Button
          label={picked.length > 1 ? `Start group (${picked.length + 1} people)` : "Start chat"}
          kind="coral"
          disabled={!picked.length}
          loading={busy}
          onPress={start}
        />
        <Txt variant="meta">People who only take messages from people they follow, or none, can't be added.</Txt>
      </View>
      <FlatList
        data={found}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const on = picked.some((x) => x.id === item.id);
          return (
            <Pressable
              onPress={() => toggle(item)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: SPACE.screen, paddingVertical: 10, backgroundColor: pressed ? c.sand : on ? c.coralTint : "transparent" })}
            >
              <Avatar uri={item.avatar_url} name={item.username} size={40} />
              <View style={{ flex: 1 }}>
                <Txt variant="uiStrong">{personName(item.display_name, item.username)}</Txt>
              </View>
            </Pressable>
          );
        }}
      />
      </KeyboardAvoid>
    </Screen>
  );
}
