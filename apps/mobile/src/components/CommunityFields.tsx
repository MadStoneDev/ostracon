import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { uploadFile } from "@/api/upload";
import { IconArrowDown, IconArrowUp, IconCheck, IconPhotoPlus, IconPlus, IconTrash } from "@/components/icons";
import { Avatar, Button, Field, Icon, IconButton, Txt } from "@/components/ui";
import { UploadError } from "@/lib/upload";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import {
  COMMUNITY_RULES_MAX,
  COMMUNITY_RULE_DESCRIPTION_MAX,
  COMMUNITY_RULE_TITLE_MAX,
  type EditableRule,
} from "@ostracon/shared/community-admin";
import { COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_LABELS } from "@ostracon/shared/community-rules";

/** Category choices: none, or one of Connect's topics. */
export const CATEGORY_CHOICES: readonly { value: string; label: string; hint?: string }[] = [
  { value: "", label: "None", hint: "Not listed under a topic." },
  ...COMMUNITY_CATEGORIES.map((c) => ({ value: c as string, label: COMMUNITY_CATEGORY_LABELS[c] })),
];

export type CommunityImages = { avatarUrl: string | null; coverUrl: string | null };

/**
 * A community's banner and picture, as the website's form has them
 * (apps/web/src/components/communities/community-images-field.tsx): each is
 * uploaded to POST /api/upload (covers, avatars), where the image check
 * runs before it's stored; the caller saves the URLs with the community.
 */
export function CommunityImagesField({
  value,
  name,
  onChange,
  onBusy,
}: {
  value: CommunityImages;
  name: string;
  onChange: (next: CommunityImages) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { api } = useSession();
  const c = useColors();
  const [uploading, setUploading] = useState<null | "avatar" | "cover">(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(kind: "avatar" | "cover") {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      exif: false,
      allowsEditing: true,
      aspect: kind === "avatar" ? [1, 1] : [3, 1],
    });
    if (r.canceled || !r.assets[0]) return;
    const asset = r.assets[0];
    setUploading(kind);
    onBusy?.(true);
    try {
      const url = await uploadFile(api, asset.uri, kind, asset.mimeType);
      onChange(kind === "avatar" ? { ...value, avatarUrl: url } : { ...value, coverUrl: url });
    } catch (e) {
      setError(e instanceof UploadError ? e.message : "Couldn't upload that image");
    } finally {
      setUploading(null);
      onBusy?.(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 10 }}>
        <Txt variant="label">Banner (optional)</Txt>
        {value.coverUrl ? (
          <Image
            source={{ uri: value.coverUrl }}
            style={{ height: 100, borderRadius: RADII.card, backgroundColor: c.sand }}
            contentFit="cover"
            accessibilityLabel="The community's banner"
            transition={160}
          />
        ) : (
          <View style={{ height: 100, borderRadius: RADII.card, backgroundColor: c.sand }} />
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            label={value.coverUrl ? "Change banner" : "Add a banner"}
            kind="secondary"
            size="sm"
            loading={uploading === "cover"}
            disabled={uploading !== null}
            onPress={() => pick("cover")}
          />
          {value.coverUrl ? (
            <Button label="Remove" kind="ghost" size="sm" disabled={uploading !== null} onPress={() => onChange({ ...value, coverUrl: null })} />
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {value.avatarUrl ? (
          <Avatar uri={value.avatarUrl} name={name || value.avatarUrl} size={56} square />
        ) : (
          // No picture yet: a dashed tile with the photo icon, like Add photo
          // on a profile (F.38; was a "?" letter). The button beside it says
          // the same for screen readers.
          <Pressable
            onPress={uploading === null ? () => pick("avatar") : undefined}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={({ pressed }) => ({
              width: 56,
              height: 56,
              borderRadius: RADII.community,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: c.ruleStrong,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? c.sand : "transparent",
            })}
          >
            <Icon icon={IconPhotoPlus} size={22} tone="pencil" />
          </Pressable>
        )}
        <Button
          label={value.avatarUrl ? "Change picture" : "Add a picture"}
          kind="secondary"
          size="sm"
          loading={uploading === "avatar"}
          disabled={uploading !== null}
          onPress={() => pick("avatar")}
        />
        {value.avatarUrl ? (
          <Button label="Remove" kind="ghost" size="sm" disabled={uploading !== null} onPress={() => onChange({ ...value, avatarUrl: null })} />
        ) : null}
      </View>
      {error ? (
        <Txt variant="small" tone="danger">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

/** One choice of a few, with its hint under it (join type, who can post, category). */
export function ChoiceList<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Txt variant="label">{label}</Txt>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 52,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: RADII.input,
              borderWidth: on ? 2 : 1,
              borderColor: on ? c.coral : c.ruleStrong,
              backgroundColor: pressed ? c.sand : c.sheet,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="uiStrong">{o.label}</Txt>
              {o.hint ? <Txt variant="meta">{o.hint}</Txt> : null}
            </View>
            {on ? <Icon icon={IconCheck} size={18} tone="coral" /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The rules editor (as the website's RulesFields): a title and a
 * description each, reorder, remove, add up to the limit. Rules missing
 * either part aren't saved (cleanCommunityRules).
 */
export function RulesFields({ rules, onChange }: { rules: EditableRule[]; onChange: (next: EditableRule[]) => void }) {
  const c = useColors();
  const set = (i: number, patch: Partial<EditableRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= rules.length) return;
    const next = [...rules];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <View style={{ gap: 12 }}>
      {rules.length === 0 ? (
        <Txt variant="ui" tone="pencil">
          No rules yet. Ostracon's own rules always apply.
        </Txt>
      ) : null}
      {rules.map((r, i) => (
        <View key={i} style={{ gap: 8, padding: 12, borderRadius: RADII.card, borderWidth: 1, borderColor: c.rule, backgroundColor: c.sheet }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Txt variant="uiStrong" style={{ flex: 1 }}>
              Rule {i + 1}
            </Txt>
            <IconButton icon={IconArrowUp} label={`Move rule ${i + 1} up`} onPress={() => move(i, -1)} disabled={i === 0} />
            <IconButton icon={IconArrowDown} label={`Move rule ${i + 1} down`} onPress={() => move(i, 1)} disabled={i === rules.length - 1} />
            <IconButton icon={IconTrash} label={`Remove rule ${i + 1}`} onPress={() => onChange(rules.filter((_, j) => j !== i))} />
          </View>
          <Field placeholder="Title" value={r.title} onChangeText={(t) => set(i, { title: t })} maxLength={COMMUNITY_RULE_TITLE_MAX} />
          <Field
            placeholder="What it means"
            value={r.description}
            onChangeText={(t) => set(i, { description: t })}
            maxLength={COMMUNITY_RULE_DESCRIPTION_MAX}
            multiline
            style={{ minHeight: 72, textAlignVertical: "top" }}
          />
        </View>
      ))}
      {rules.length < COMMUNITY_RULES_MAX ? (
        <Button label="Add a rule" kind="secondary" size="sm" icon={IconPlus} onPress={() => onChange([...rules, { title: "", description: "" }])} />
      ) : null}
    </View>
  );
}
