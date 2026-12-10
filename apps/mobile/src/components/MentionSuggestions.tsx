import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { postsApi, type MentionPerson } from "@/api/posts";
import { MENTION_DEBOUNCE_MS, activeMention, mentionPath, pickMention, type Selection } from "@/lib/mentions";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { personName } from "@ostracon/shared/display-name";
import type { MentionQuery } from "@ostracon/shared/mentions";
import { Avatar, Txt } from "./ui";

/**
 * @-autocomplete for a TextInput (F.23): pass the text and selection, get
 * the people to suggest (150 ms after typing stops) and `pick`, which gives
 * the new text and cursor.
 */
export function useMentions(text: string, selection: Selection | null) {
  const { api } = useSession();
  const query = activeMention(text, selection);
  const q = query?.query ?? null;
  const [people, setPeople] = useState<MentionPerson[]>([]);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    if (q === null) {
      setPeople([]);
      return;
    }
    const t = setTimeout(() => {
      postsApi
        .mentions(api, mentionPath(q))
        .then((r) => n === seq.current && setPeople(r.people))
        .catch(() => n === seq.current && setPeople([]));
    }, MENTION_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [api, q]);

  const open = query !== null && people.length > 0 && dismissed !== `${query.start}:${q}`;
  return {
    query,
    people: open ? people : [],
    pick: (person: MentionPerson) => (query ? pickMention(text, query, person.username) : null),
    dismiss: () => query && setDismissed(`${query.start}:${q}`),
  };
}

/** A row of people to mention, above the keyboard. */
export function MentionSuggestions({
  people,
  onPick,
}: {
  people: MentionPerson[];
  query?: MentionQuery | null;
  onPick: (person: MentionPerson) => void;
}) {
  const c = useColors();
  if (!people.length) return null;
  return (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      accessibilityLabel="People to mention"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
    >
      {people.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => onPick(p)}
          accessibilityRole="button"
          accessibilityLabel={`Mention ${personName(p.displayName, p.username)}, @${p.username}`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 40,
            paddingLeft: 4,
            paddingRight: 12,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: c.ruleStrong,
            backgroundColor: c.paper,
          }}
        >
          <Avatar uri={p.avatarUrl} name={p.username} size={28} />
          <Txt variant="small" numberOfLines={1}>
            @{p.username}
          </Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}
