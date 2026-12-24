import { useState } from "react";
import { View } from "react-native";
import { friendlyError } from "@/api/http";
import { collectionsApi } from "@/api/plus";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { COLLECTIONS_COPY, MAX_COLLECTION_NAME_LENGTH, type Collection } from "@ostracon/shared/collections";
import { IconPlus } from "./icons";
import { Button, Field, Icon, PressScale, Txt } from "./ui";

/** The dashed "New collection" button, which becomes a name box (as the web's). */
export function NewCollection({ onCreated }: { onCreated: (collection: Collection) => void }) {
  const c = useColors();
  const [naming, setNaming] = useState(false);
  if (!naming) {
    return (
      <PressScale
        onPress={() => setNaming(true)}
        accessibilityRole="button"
        accessibilityLabel={COLLECTIONS_COPY.create}
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          borderRadius: RADII.card,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: c.ruleStrong,
        }}
      >
        <Icon icon={IconPlus} size={18} />
        <Txt variant="uiStrong">{COLLECTIONS_COPY.create}</Txt>
      </PressScale>
    );
  }
  return (
    <CollectionNameForm
      submit="Create"
      onSave={async (api, name) => {
        const made = await collectionsApi.create(api, name);
        setNaming(false);
        onCreated(made);
      }}
    />
  );
}

/** A collection's name, to make or rename one. */
export function CollectionNameForm({
  initial = "",
  submit,
  onSave,
}: {
  initial?: string;
  submit: string;
  onSave: (api: ReturnType<typeof useSession>["api"], name: string) => Promise<void>;
}) {
  const { api } = useSession();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(api, name);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <Field
        label={COLLECTIONS_COPY.name}
        value={name}
        onChangeText={setName}
        maxLength={MAX_COLLECTION_NAME_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        error={error}
      />
      <Button label={submit} loading={busy} disabled={!name.trim()} onPress={() => void save()} />
    </View>
  );
}
