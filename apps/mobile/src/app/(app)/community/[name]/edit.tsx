import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { communityAdmin } from "@/api/community-admin";
import type { Community } from "@/api/communities";
import { friendlyError } from "@/api/http";
import { CATEGORY_CHOICES, ChoiceList, CommunityImagesField, type CommunityImages } from "@/components/CommunityFields";
import { KeyboardScroll } from "@/components/Keyboard";
import { ManagedScreen, forgetCommunity, useManagedCommunity } from "@/components/ManagedCommunity";
import { useToast } from "@/components/toast";
import { Button, Card, ErrorNote, Field, ToggleRow, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import {
  COMMUNITY_DESCRIPTION_MAX,
  COMMUNITY_DISPLAY_NAME_MAX,
  JOIN_TYPES,
  JOIN_TYPE_OPTIONS,
  POST_PERMISSIONS,
  POST_PERMISSION_OPTIONS,
  checkCommunityFields,
  isJoinType,
  isPostPermission,
  type JoinType,
  type PostPermission,
} from "@ostracon/shared/community-admin";
import { isCommunityCategory } from "@ostracon/shared/community-rules";

/** A community's settings (PATCH /api/communities/:name), as the website's settings form. */
export default function EditCommunity() {
  const { name, head } = useManagedCommunity();
  return (
    <ManagedScreen title="Settings" head={head}>
      {({ community }) => <SettingsForm key={community.id} community={community} onSaved={() => head.refresh()} name={name} />}
    </ManagedScreen>
  );
}

function SettingsForm({ community, name, onSaved }: { community: Community; name: string; onSaved: () => void }) {
  const { api, userId } = useSession();
  const toast = useToast();
  const [images, setImages] = useState<CommunityImages>({ avatarUrl: community.avatar_url, coverUrl: community.cover_url });
  const [displayName, setDisplayName] = useState(community.display_name ?? "");
  const [description, setDescription] = useState(community.description ?? "");
  const [category, setCategory] = useState(isCommunityCategory(community.category) ? community.category : "");
  const [joinType, setJoinType] = useState<JoinType>(isJoinType(community.join_type) ? community.join_type : "open");
  const [postPermission, setPostPermission] = useState<PostPermission>(
    isPostPermission(community.post_permission) ? community.post_permission : "members",
  );
  const [nsfw, setNsfw] = useState(!!community.is_nsfw);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const checked = checkCommunityFields({ displayName, description, category, joinType, postPermission });
    if (!checked.ok) return setError(checked.problem);
    setBusy(true);
    try {
      await communityAdmin.update(api, name, {
        display_name: checked.fields.displayName,
        description: description.trim(),
        category: category || null,
        join_type: joinType,
        post_permission: postPermission,
        avatar_url: images.avatarUrl,
        cover_url: images.coverUrl,
        ...(nsfw !== !!community.is_nsfw ? { is_nsfw: nsfw } : {}),
      });
      haptics.success();
      forgetCommunity(userId, name);
      onSaved();
      toast("Settings saved");
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 20, paddingBottom: 48 }}>
      <CommunityImagesField value={images} name={displayName} onChange={setImages} onBusy={setUploading} />
      <Field
        label="Community name"
        value={displayName}
        onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
        maxLength={COMMUNITY_DISPLAY_NAME_MAX}
      />
      <View style={{ gap: 6 }}>
        <Txt variant="label">Web address</Txt>
        <Txt variant="ui" tone="pencil">
          /connect/{community.name} (it can't be changed)
        </Txt>
      </View>
      <Field
        label={`Description · ${description.length}/${COMMUNITY_DESCRIPTION_MAX}`}
        value={description}
        onChangeText={setDescription}
        maxLength={COMMUNITY_DESCRIPTION_MAX}
        multiline
        style={{ minHeight: 96, textAlignVertical: "top" }}
      />
      <ChoiceList label="Topic" options={CATEGORY_CHOICES} value={category} onChange={setCategory} />
      <ChoiceList label="Who can join" options={JOIN_TYPES.map((t) => ({ value: t, ...JOIN_TYPE_OPTIONS[t] }))} value={joinType} onChange={setJoinType} />
      <ChoiceList
        label="Who can post"
        options={POST_PERMISSIONS.map((p) => ({ value: p, ...POST_PERMISSION_OPTIONS[p] }))}
        value={postPermission}
        onChange={setPostPermission}
      />
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <ToggleRow
          label="NSFW community"
          detail="Hidden from people who haven't chosen to see NSFW posts."
          value={nsfw}
          onChange={setNsfw}
        />
      </Card>
      {error ? <ErrorNote message={error} /> : null}
      <Button label="Save" size="lg" full loading={busy} disabled={uploading} onPress={save} />
    </KeyboardScroll>
  );
}
