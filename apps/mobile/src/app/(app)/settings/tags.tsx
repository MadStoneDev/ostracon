import { useState } from "react";
import { View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { IconX } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Button, Chip, ChipRow, Field, Screen, Section, Segmented, Txt } from "@/components/ui";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { normaliseTag, tagError, visibleTagList } from "@/lib/settings";
import { SPACE } from "@/theme/tokens";

type Which = "content_tag_blocklist" | "content_tag_mutelist";

/** Blocked tags hide posts everywhere; muted tags collapse them behind a tap. */
export default function Tags() {
  const { settings, status, update } = useSettings();
  const [which, setWhich] = useState<Which>("content_tag_blocklist");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const list = settings[which];
  const { shown, hidden } = visibleTagList(list);

  function add() {
    const e = tagError(text, list);
    if (e) {
      setError(e);
      return;
    }
    update({ [which]: [...list, normaliseTag(text)] } as Partial<typeof settings>);
    setText("");
    setError(null);
  }

  return (
    <Screen>
      <TopBar back title="Blocked & muted tags" search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
        <Segmented
          options={[
            { value: "content_tag_blocklist", label: "Blocked" },
            { value: "content_tag_mutelist", label: "Muted" },
          ]}
          value={which}
          onChange={(v) => {
            setWhich(v);
            setError(null);
          }}
        />
        <Txt variant="small">
          {which === "content_tag_blocklist" ? "Posts with these tags are hidden everywhere, search included." : "Posts with these tags are collapsed until you tap."}
        </Txt>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <Field label="Add a tag" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} onSubmitEditing={add} returnKeyType="done" error={error} />
          </View>
          <Button label="Add" onPress={add} />
        </View>
        <Section title={which === "content_tag_blocklist" ? "Blocked" : "Muted"} footer={saveLabel(status)}>
          <View style={{ padding: 8 }}>
            {shown.length ? (
              <ChipRow>
                {shown.map((t) => (
                  <Chip key={t} label={`#${t}`} icon={IconX} onPress={() => update({ [which]: list.filter((x) => x !== t) } as Partial<typeof settings>)} />
                ))}
              </ChipRow>
            ) : (
              <Txt variant="meta" style={{ padding: 4 }}>
                None yet.
              </Txt>
            )}
            {hidden ? (
              <Txt variant="meta" style={{ padding: 4 }}>
                {hidden} more {hidden === 1 ? "tag is" : "tags are"} managed on the website.
              </Txt>
            ) : null}
          </View>
        </Section>
      </KeyboardScroll>
    </Screen>
  );
}
