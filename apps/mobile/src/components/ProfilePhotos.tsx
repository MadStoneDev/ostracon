import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import {
  MAX_PROFILE_PHOTOS,
  PROFILE_PHOTOS_COPY as COPY,
  PROFILE_PHOTO_POLICY,
  canAddPhoto,
  movePhoto,
  photoStripShown,
  type ProfilePhoto,
} from "@ostracon/shared/profile-photos";
import { MAX_ALT_TEXT_LENGTH } from "@ostracon/shared/uploads";
import { friendlyError, type Api } from "@/api/http";
import { photosApi } from "@/api/photos";
import { AltBadge, ImageViewer } from "@/components/ImageViewer";
import { IconArrowDown, IconArrowUp, IconFlag, IconPencil, IconPhotoPlus, IconTrash } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Button, Field, IconButton, Sheet, Txt } from "@/components/ui";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

const THUMB = { width: 112, height: 150 };

/**
 * Profile photos (ProfilePhotos.dc.html, option A): tall thumbnails under
 * the bio that scroll sideways; tap one for the full-screen viewer, which
 * swipes through them all. Your own profile has "Add photo" at the end of
 * the strip and "Edit photos" (reorder, delete, alt text); others can
 * report a photo from the viewer. As the web's
 * apps/web/src/components/profile/profile-photos.tsx.
 */
export function ProfilePhotos({
  api,
  photos,
  onChange,
  own,
  ownerName,
}: {
  api: Api;
  photos: ProfilePhoto[];
  onChange: (photos: ProfilePhoto[]) => void;
  own: boolean;
  ownerName: string;
}) {
  const c = useColors();
  const toast = useToast();
  const [viewing, setViewing] = useState<number | null>(null);
  const [picked, setPicked] = useState<{ uri: string; mime: string | null } | null>(null);
  const [editing, setEditing] = useState(false);

  if (!photoStripShown(own, photos.length)) return null;
  const current = viewing !== null ? photos[viewing] : null;

  async function pick() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, exif: false });
    if (r.canceled || !r.assets[0]) return;
    setPicked({ uri: r.assets[0].uri, mime: r.assets[0].mimeType ?? null });
  }

  return (
    <View style={{ paddingTop: 4, gap: 8 }} accessibilityLabel={own ? COPY.heading : `${ownerName}'s photos`}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: SPACE.screen }}>
        <Txt variant="label" accessibilityRole="header">
          {COPY.heading}
          {own ? `  ${COPY.count(photos.length, MAX_PROFILE_PHOTOS)}` : ""}
        </Txt>
        {own && photos.length > 0 ? <Button label={COPY.edit} icon={IconPencil} kind="ghost" size="sm" onPress={() => setEditing(true)} /> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: SPACE.screen }}>
        {photos.map((p, i) => (
          <Pressable
            key={p.id}
            onPress={() => setViewing(i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${COPY.photoOf(i + 1, photos.length)}${p.alt ? `: ${p.alt}` : ""}`}
            accessibilityHint="Opens it full screen"
            style={{ ...THUMB, borderRadius: 12, overflow: "hidden", backgroundColor: c.sand }}
          >
            <Image source={{ uri: p.url }} style={{ width: "100%", height: "100%" }} contentFit="cover" accessibilityIgnoresInvertColors />
            {p.alt ? <AltBadge /> : null}
          </Pressable>
        ))}
        {canAddPhoto(own, photos.length) ? (
          <Pressable
            onPress={pick}
            accessibilityRole="button"
            accessibilityLabel={COPY.add}
            style={({ pressed }) => ({
              ...THUMB,
              borderRadius: 12,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: c.ruleStrong,
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              backgroundColor: pressed ? c.sand : "transparent",
            })}
          >
            <IconPhotoPlus size={24} color={c.pencil} strokeWidth={1.5} />
            <Txt variant="small" style={{ color: c.pencil }}>
              {COPY.add}
            </Txt>
          </Pressable>
        ) : null}
      </ScrollView>

      {current && viewing !== null ? (
        <ImageViewer
          uri={current.url}
          alt={current.alt}
          label="Photo"
          open
          onClose={() => setViewing(null)}
          count={photos.length}
          index={viewing}
          onNavigate={setViewing}
          counterLabel={COPY.photoOf(viewing + 1, photos.length)}
          actions={
            own ? null : (
              <Pressable
                onPress={() => {
                  setViewing(null);
                  router.push({ pathname: "/report", params: { type: "photo", targetId: current.id, label: `${ownerName}'s photo` } });
                }}
                accessibilityRole="button"
                accessibilityLabel={COPY.report}
                hitSlop={6}
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" }}
              >
                <IconFlag size={20} color="#F6F3EE" strokeWidth={1.5} />
              </Pressable>
            )
          }
        />
      ) : null}

      {own ? (
        <AddPhotoSheet
          // A new pick starts a fresh form.
          key={picked?.uri ?? "none"}
          api={api}
          picked={picked}
          onClose={() => setPicked(null)}
          onAdded={(next) => {
            onChange(next);
            setPicked(null);
            toast("Photo added");
          }}
        />
      ) : null}
      {own ? <EditPhotosSheet api={api} open={editing} onClose={() => setEditing(false)} photos={photos} onChange={onChange} /> : null}
    </View>
  );
}

function AddPhotoSheet({
  api,
  picked,
  onClose,
  onAdded,
}: {
  api: Api;
  picked: { uri: string; mime: string | null } | null;
  onClose: () => void;
  onAdded: (photos: ProfilePhoto[]) => void;
}) {
  const [alt, setAlt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!picked || busy) return;
    setBusy(true);
    setError(null);
    try {
      onAdded(await photosApi.add(api, picked.uri, picked.mime, alt));
    } catch (e) {
      // A refusal names the rule broken.
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={!!picked} onClose={() => !busy && onClose()} title={COPY.add} scroll>
      <View style={{ gap: 12 }}>
        {picked ? (
          <Image source={{ uri: picked.uri }} style={{ width: 165, height: 220, borderRadius: 12, alignSelf: "center" }} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : null}
        <Txt variant="small">{PROFILE_PHOTO_POLICY.allowed}</Txt>
        <Txt variant="meta">{PROFILE_PHOTO_POLICY.refused}</Txt>
        <Field label={COPY.altLabel} hint={COPY.altHint} value={alt} onChangeText={setAlt} maxLength={MAX_ALT_TEXT_LENGTH} multiline error={error} />
        <Button label={busy ? COPY.uploading : COPY.add} loading={busy} onPress={send} />
      </View>
    </Sheet>
  );
}

function EditPhotosSheet({
  api,
  open,
  onClose,
  photos,
  onChange,
}: {
  api: Api;
  open: boolean;
  onClose: () => void;
  photos: ProfilePhoto[];
  onChange: (photos: ProfilePhoto[]) => void;
}) {
  const c = useColors();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [altFor, setAltFor] = useState<ProfilePhoto | null>(null);
  const [altText, setAltText] = useState("");

  async function move(id: string, step: -1 | 1) {
    const ids = movePhoto(photos.map((p) => p.id), id, step);
    const before = photos;
    onChange(ids.map((x) => photos.find((p) => p.id === x)!));
    setBusy(true);
    try {
      onChange((await photosApi.reorder(api, ids)).photos);
    } catch (e) {
      onChange(before);
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function remove(p: ProfilePhoto) {
    Alert.alert(COPY.deleteConfirm, COPY.deleteBody, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            onChange((await photosApi.remove(api, p.id)).photos);
          } catch (e) {
            toast(friendlyError(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  async function saveAlt() {
    if (!altFor) return;
    setBusy(true);
    try {
      const value = altText.trim() || null;
      await photosApi.setAlt(api, altFor.id, value);
      onChange(photos.map((p) => (p.id === altFor.id ? { ...p, alt: value } : p)));
      setAltFor(null);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={() => (altFor ? setAltFor(null) : onClose())} title={altFor ? (altFor.alt ? COPY.editAlt : COPY.addAlt) : COPY.edit} scroll>
      {altFor ? (
        <View style={{ gap: 12 }}>
          <Field label={COPY.altLabel} hint={COPY.altHint} value={altText} onChangeText={setAltText} maxLength={MAX_ALT_TEXT_LENGTH} multiline autoFocus />
          <Button label="Save" loading={busy} onPress={saveAlt} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {photos.map((p, i) => (
            <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: c.rule, borderRadius: 14, padding: 8 }}>
              <Image source={{ uri: p.url }} style={{ width: 54, height: 72, borderRadius: 10 }} contentFit="cover" accessibilityIgnoresInvertColors />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="uiStrong">{COPY.photoOf(i + 1, photos.length)}</Txt>
                <Pressable
                  onPress={() => {
                    setAltFor(p);
                    setAltText(p.alt ?? "");
                  }}
                  accessibilityRole="button"
                  hitSlop={6}
                >
                  <Txt variant="small" numberOfLines={1} style={{ color: c.coralInk }}>
                    {p.alt ? `${COPY.editAlt}: ${p.alt}` : COPY.addAlt}
                  </Txt>
                </Pressable>
              </View>
              <IconButton icon={IconArrowUp} label={COPY.moveEarlier} disabled={busy || i === 0} onPress={() => move(p.id, -1)} />
              <IconButton icon={IconArrowDown} label={COPY.moveLater} disabled={busy || i === photos.length - 1} onPress={() => move(p.id, 1)} />
              <IconButton icon={IconTrash} label={COPY.delete} disabled={busy} onPress={() => remove(p)} />
            </View>
          ))}
          {photos.length === 0 ? <Txt variant="meta">{COPY.empty}</Txt> : null}
          <Button label={COPY.done} kind="secondary" onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}
