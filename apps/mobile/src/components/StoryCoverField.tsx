import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { uploadFile } from "@/api/upload";
import { IconBook, IconPhoto, IconTrash } from "@/components/icons";
import { Button, Field, Icon, Txt } from "@/components/ui";
import { UploadError } from "@/lib/upload";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";
import { MAX_ALT_TEXT_LENGTH } from "@ostracon/shared/uploads";

export type CoverValue = { url: string | null; alt: string };

/**
 * A story's cover, as the website's story form has it: Add cover / Change
 * cover / Remove, then "Cover alt text". The image is uploaded to POST
 * /api/upload (story-covers), where it's checked before it's stored; the
 * caller saves the URL and alt text with the story (POST or PATCH
 * /api/stories).
 */
export function StoryCoverField({
  value,
  onChange,
  onBusy,
}: {
  value: CoverValue;
  onChange: (next: CoverValue) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { api } = useSession();
  const c = useColors();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      exif: false,
      allowsEditing: true,
      aspect: [2, 3],
    });
    if (r.canceled || !r.assets[0]) return;
    const asset = r.assets[0];
    setUploading(true);
    onBusy?.(true);
    try {
      const url = await uploadFile(api, asset.uri, "story-cover", asset.mimeType);
      onChange({ url, alt: value.alt });
    } catch (e) {
      setError(e instanceof UploadError ? e.message : "Couldn't upload that image");
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
        <View
          style={{
            width: 72,
            height: 108,
            borderRadius: RADII.cover,
            backgroundColor: c.sand,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {value.url ? (
            <Image
              source={{ uri: value.url }}
              style={{ width: 72, height: 108 }}
              contentFit="cover"
              accessibilityLabel={value.alt || "Story cover"}
            />
          ) : (
            <Icon icon={IconBook} size={24} tone="pencil" />
          )}
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Txt variant="label">Cover</Txt>
          <Txt variant="meta">Optional. Without one, readers see the title set on a plain cover.</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button
              label={uploading ? "Checking image…" : value.url ? "Change cover" : "Add cover"}
              icon={IconPhoto}
              kind="secondary"
              size="sm"
              disabled={uploading}
              onPress={pick}
            />
            {value.url ? (
              <Button label="Remove" icon={IconTrash} kind="secondary" size="sm" onPress={() => onChange({ url: null, alt: "" })} />
            ) : null}
          </View>
        </View>
      </View>
      {error ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}
      {value.url ? (
        <Field
          label="Cover alt text"
          value={value.alt}
          onChangeText={(alt) => onChange({ url: value.url, alt })}
          maxLength={MAX_ALT_TEXT_LENGTH}
          placeholder="Describe the cover for people who can't see it"
        />
      ) : null}
    </View>
  );
}

/** What the story API takes: alt text only with a cover. */
export function coverBody(value: CoverValue): { coverUrl: string | null; coverAlt: string | null } {
  return { coverUrl: value.url, coverAlt: value.url ? value.alt.trim() || null : null };
}
