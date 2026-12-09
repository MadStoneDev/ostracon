import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { uploadFile } from "@/api/upload";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Avatar, Button, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { profilePatch, MAX_BIO, MAX_DISPLAY_NAME } from "@/lib/profile-form";
import { useAccounts, useSession } from "@/state/accounts";
import { profileUpdates, type SavedProfile } from "@/state/profile-updates";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { BIO_FORMAT_HINT } from "@ostracon/shared/bio";

type PatchResult = { updated: string[]; profile?: SavedProfile };

/**
 * Display name, bio, profile photo and banner: PATCH /api/profile (the
 * server runs the display name through text moderation, cleans the bio and
 * checks the images are your own uploads; /api/upload checked them with
 * Sightengine before storing). The saved profile comes back and is shown
 * at once wherever it's open (src/state/profile-updates.ts). Usernames and
 * dates of birth can't be changed.
 */
export default function EditProfile() {
  const c = useColors();
  const { api, account, profile } = useSession();
  const { refresh, setLocalProfile } = useAccounts();
  const toast = useToast();
  const [initial, setInitial] = useState({ displayName: profile?.display_name ?? "", bio: profile?.bio ?? "" });
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [bio, setBio] = useState(initial.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(profile?.cover_url ?? null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<null | "avatar" | "cover">(null);
  const [error, setError] = useState<string | null>(null);

  /** After any saved change: show it everywhere straight away. */
  async function saved(r: PatchResult) {
    if (r.profile) {
      profileUpdates.publish(r.profile);
      setAvatarUrl(r.profile.avatarUrl);
      setCoverUrl(r.profile.coverUrl);
      await setLocalProfile({ avatarUrl: r.profile.avatarUrl, displayName: r.profile.displayName });
    }
    refresh().catch(() => {});
  }

  async function pick(kind: "avatar" | "cover") {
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
    setError(null);
    try {
      const url = await uploadFile(api, asset.uri, kind, asset.mimeType);
      const res = await api.patch<PatchResult>("/api/profile", kind === "avatar" ? { avatarUrl: url } : { coverUrl: url });
      await saved(res);
      haptics.success();
      toast(kind === "avatar" ? "Photo updated" : "Banner updated");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setUploading(null);
    }
  }

  async function removeCover() {
    setUploading("cover");
    setError(null);
    try {
      await saved(await api.patch<PatchResult>("/api/profile", { coverUrl: null }));
      toast("Banner removed");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setUploading(null);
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
      const res = await api.patch<PatchResult>("/api/profile", patch.patch);
      haptics.success();
      await saved(res);
      // The server's version (the bio cleaned) is what's stored now.
      const next = { displayName: res.profile?.displayName ?? displayName, bio: res.profile?.bio ?? "" };
      setInitial(next);
      setDisplayName(next.displayName);
      setBio(next.bio);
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
          <View style={{ gap: 10 }}>
            <Txt variant="label">Banner</Txt>
            {coverUrl ? (
              <Image
                source={{ uri: coverUrl }}
                style={{ height: 110, borderRadius: RADII.card, backgroundColor: c.sand }}
                contentFit="cover"
                accessibilityLabel="Your banner"
                transition={160}
              />
            ) : (
              <View style={{ height: 110, borderRadius: RADII.card, backgroundColor: c.sand }} />
            )}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button
                label={coverUrl ? "Change banner" : "Add a banner"}
                kind="secondary"
                size="sm"
                loading={uploading === "cover"}
                disabled={uploading !== null}
                onPress={() => pick("cover")}
              />
              {coverUrl ? <Button label="Remove banner" kind="ghost" size="sm" disabled={uploading !== null} onPress={removeCover} /> : null}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar uri={avatarUrl} name={account.username ?? ""} size={64} />
            <Button
              label={avatarUrl ? "Change photo" : "Add a photo"}
              kind="secondary"
              size="sm"
              loading={uploading === "avatar"}
              disabled={uploading !== null}
              onPress={() => pick("avatar")}
            />
          </View>
          <Field
            label="Display name (optional)"
            value={displayName}
            onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
            maxLength={MAX_DISPLAY_NAME}
            hint={`Shown as "Name · @${account.username}". Up to ${MAX_DISPLAY_NAME} characters.`}
          />
          <Field
            label={`Bio (optional) · ${[...bio].length}/${MAX_BIO}`}
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={MAX_BIO}
            hint={`Use ${BIO_FORMAT_HINT}. Empty lines are kept.`}
            style={{ minHeight: 120, textAlignVertical: "top" }}
          />
          <Txt variant="meta">Your username (@{account.username}) and date of birth can't be changed.</Txt>
          {error ? <ErrorNote message={error} /> : null}
          <Button label="Save" size="lg" full loading={busy} onPress={save} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
