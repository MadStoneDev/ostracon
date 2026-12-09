import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { ApiError, friendlyError } from "@/api/http";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, Button, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { profilePatch, MAX_BIO, MAX_DISPLAY_NAME } from "@/lib/profile-form";
import { useAccounts, useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";

/**
 * Display name, bio and profile photo: PATCH /api/profile (the server runs
 * the display name through text moderation, strips HTML from the bio and
 * checks the photo). Usernames and dates of birth can't be changed.
 */
export default function EditProfile() {
  const { api, account, profile } = useSession();
  const { refresh, setLocalProfile } = useAccounts();
  const toast = useToast();
  const initial = { displayName: profile?.display_name ?? "", bio: profile?.bio ?? "" };
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [bio, setBio] = useState(initial.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url ?? null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickAvatar() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, exif: false, allowsEditing: true, aspect: [1, 1] });
    if (r.canceled || !r.assets[0]) return;
    const asset = r.assets[0];
    setUploading(true);
    setError(null);
    try {
      const type = asset.mimeType ?? "image/jpeg";
      const ext = type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
      const form = new FormData();
      form.append("file", { uri: asset.uri, name: `avatar.${ext}`, type } as unknown as Blob);
      form.append("bucket", "ostracon-avatars");
      form.append("prefix", "avatars");
      const up = await api.upload<{ url: string }>("/api/upload", form);
      await api.patch("/api/profile", { avatarUrl: up.url });
      setAvatarUrl(up.url);
      await setLocalProfile({ avatarUrl: up.url });
      haptics.success();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 422 ? "That photo can't be used. Please pick another." : friendlyError(e));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    const patch = profilePatch(initial, { displayName, bio });
    if ("error" in patch) {
      setError(patch.error);
      return;
    }
    if (!Object.keys(patch.patch).length) {
      toast("Nothing to save.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.patch("/api/profile", patch.patch);
      haptics.success();
      if ("displayName" in patch.patch) await setLocalProfile({ displayName: patch.patch.displayName ?? null });
      await refresh();
      toast("Profile saved");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar back title="Edit profile" search={false} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 18 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar uri={avatarUrl} name={account.username ?? ""} size={64} />
            <Button label={avatarUrl ? "Change photo" : "Add a photo"} kind="secondary" size="sm" loading={uploading} onPress={pickAvatar} />
          </View>
          <Field
            label="Display name (optional)"
            value={displayName}
            onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
            maxLength={MAX_DISPLAY_NAME}
            hint={`Shown as "Name · @${account.username}". Up to ${MAX_DISPLAY_NAME} characters.`}
          />
          <Field label="Bio (optional)" value={bio} onChangeText={setBio} multiline maxLength={MAX_BIO} style={{ minHeight: 96, textAlignVertical: "top" }} />
          <Txt variant="meta">Your username (@{account.username}) and date of birth can't be changed.</Txt>
          {error ? <ErrorNote message={error} /> : null}
          <Button label="Save" size="lg" full loading={busy} onPress={save} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
