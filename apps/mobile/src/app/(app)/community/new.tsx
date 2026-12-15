import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { communityAdmin } from "@/api/community-admin";
import { friendlyError } from "@/api/http";
import { CATEGORY_CHOICES, ChoiceList, CommunityImagesField, RulesFields, type CommunityImages } from "@/components/CommunityFields";
import { KeyboardScroll } from "@/components/Keyboard";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Field, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { WEBSITE_URL } from "@/config";
import {
  COMMUNITY_DESCRIPTION_MAX,
  COMMUNITY_DISPLAY_NAME_MAX,
  COMMUNITY_NAME_MAX,
  JOIN_TYPES,
  JOIN_TYPE_OPTIONS,
  checkCommunityFields,
  cleanCommunityRules,
  communityNameProblem,
  sanitizeCommunityName,
  type EditableRule,
  type JoinType,
} from "@ostracon/shared/community-admin";

/**
 * Start a community (POST /api/communities, F.28), as the website's form:
 * banner and picture (checked by the image check when uploaded), name and
 * URL name, description, topic, open or approval needed, and rules. You
 * become its owner.
 */
export default function NewCommunity() {
  const { api } = useSession();
  const toast = useToast();
  const [images, setImages] = useState<CommunityImages>({ avatarUrl: null, coverUrl: null });
  const [displayName, setDisplayName] = useState("");
  const [urlName, setUrlName] = useState("");
  const [urlEdited, setUrlEdited] = useState(false);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [joinType, setJoinType] = useState<JoinType>("open");
  const [rules, setRules] = useState<EditableRule[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = urlEdited ? urlName : sanitizeCommunityName(displayName);
  const nameProblem = name ? communityNameProblem(name) : null;

  async function create() {
    setError(null);
    const checked = checkCommunityFields({ displayName, description, category, joinType });
    if (!checked.ok) return setError(checked.problem);
    const problem = communityNameProblem(name);
    if (problem) return setError(problem);
    const cleaned = cleanCommunityRules(rules);
    if (!cleaned.ok) return setError(cleaned.problem);
    setBusy(true);
    try {
      const made = await communityAdmin.create(api, {
        name,
        displayName: checked.fields.displayName!,
        description: description.trim(),
        category: category || null,
        joinType,
        rules: cleaned.rules,
        avatarUrl: images.avatarUrl,
        coverUrl: images.coverUrl,
      });
      haptics.success();
      toast("Community started");
      router.replace(`/community/${made.name}`);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar back title="Start a community" search={false} notifications={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 20, paddingBottom: 48 }}>
        <CommunityImagesField value={images} name={displayName} onChange={setImages} onBusy={setUploading} />
        <Field
          label="Community name"
          value={displayName}
          onChangeText={(t) => setDisplayName(t.replace(/[\r\n]/g, " "))}
          maxLength={COMMUNITY_DISPLAY_NAME_MAX}
          placeholder="Night Shift"
        />
        <Field
          label="Web address"
          value={name}
          onChangeText={(t) => {
            setUrlEdited(true);
            setUrlName(sanitizeCommunityName(t));
          }}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={COMMUNITY_NAME_MAX}
          error={nameProblem}
          hint={name ? `${WEBSITE_URL.replace(/^https?:\/\//, "")}/connect/${name}` : "Lowercase letters, numbers and hyphens. It can't be changed later."}
        />
        <Field
          label={`Description (optional) · ${description.length}/${COMMUNITY_DESCRIPTION_MAX}`}
          value={description}
          onChangeText={setDescription}
          maxLength={COMMUNITY_DESCRIPTION_MAX}
          multiline
          style={{ minHeight: 96, textAlignVertical: "top" }}
        />
        <ChoiceList label="Topic" options={CATEGORY_CHOICES} value={category} onChange={setCategory} />
        <ChoiceList
          label="Who can join"
          options={JOIN_TYPES.map((t) => ({ value: t, ...JOIN_TYPE_OPTIONS[t] }))}
          value={joinType}
          onChange={setJoinType}
        />
        <View style={{ gap: 8 }}>
          <Txt variant="label">Rules (optional)</Txt>
          <RulesFields rules={rules} onChange={setRules} />
        </View>
        {error ? <ErrorNote message={error} /> : null}
        <Button label="Start community" size="lg" full loading={busy} disabled={uploading || !displayName.trim() || !!nameProblem} onPress={create} />
        <Txt variant="meta">You'll be its owner. Ostracon's rules apply in every community.</Txt>
      </KeyboardScroll>
    </Screen>
  );
}
