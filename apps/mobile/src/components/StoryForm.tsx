import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { friendlyError } from "@/api/http";
import { storiesApi } from "@/api/stories";
import { IconChevronRight } from "@/components/icons";
import { StoryCoverField, coverBody, type CoverValue } from "@/components/StoryCoverField";
import { Button, Field, Icon, Row, Section, Segmented, Sheet, ToggleRow, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { canPostInCommunity } from "@ostracon/shared/community-rules";
import {
  MAX_STORY_BLURB_LENGTH,
  MAX_STORY_CONTENT_WARNING_LENGTH,
  MAX_STORY_TITLE_LENGTH,
  STORY_FORM_COPY,
  STORY_STATUSES,
  STORY_STATUS_LABELS,
  normaliseStoryFields,
  type StoryStatus,
} from "@ostracon/shared/story-rules";

type Community = { id: string; name: string; display_name: string | null; post_permission?: string | null };

export type StoryFormValues = {
  title: string;
  blurb: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
  status: StoryStatus;
  isNsfw: boolean;
  contentWarning: string | null;
  communityId: string | null;
};

/**
 * A story's details, as the website's story form
 * (apps/web/src/components/story/story-form.tsx): cover and its alt text,
 * title, blurb, status, content warning and NSFW for every chapter, and a
 * community (only ones you can post in). New: POST /api/stories, then
 * `onCreated`; editing: PATCH /api/stories/:id, then `onSaved`.
 */
export function StoryForm({
  storyId,
  initial,
  onCreated,
  onSaved,
}: {
  storyId?: string;
  initial?: StoryFormValues;
  onCreated?: (id: string) => void;
  onSaved?: () => void;
}) {
  const { api, supabase, userId } = useSession();
  const editing = !!storyId;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [blurb, setBlurb] = useState(initial?.blurb ?? "");
  const [cover, setCover] = useState<CoverValue>({ url: initial?.coverUrl ?? null, alt: initial?.coverAlt ?? "" });
  const [status, setStatus] = useState<StoryStatus>(initial?.status ?? "ongoing");
  const [contentWarning, setContentWarning] = useState(initial?.contentWarning ?? "");
  const [isNsfw, setIsNsfw] = useState(initial?.isNsfw ?? false);
  const [communityId, setCommunityId] = useState<string | null>(initial?.communityId ?? null);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Communities you can post in (the server checks the same for chapters);
  // a story's current one stays listed even if you've since left it.
  useEffect(() => {
    let live = true;
    supabase
      .from("community_members")
      .select("role, communities:community_id(id, name, display_name, post_permission)")
      .eq("user_id", userId)
      .then(async ({ data }) => {
        const list = ((data ?? []) as { role: string | null; communities: unknown }[])
          .map((r) => ({ role: r.role, c: (Array.isArray(r.communities) ? r.communities[0] : r.communities) as Community | null }))
          .filter((x): x is { role: string | null; c: Community } => !!x.c)
          .filter((x) => canPostInCommunity({ member: true, role: x.role, postPermission: x.c.post_permission }))
          .map((x) => x.c)
          .sort((a, b) => a.name.localeCompare(b.name));
        const current = initial?.communityId;
        if (current && !list.some((c) => c.id === current)) {
          const { data: one } = await supabase.from("communities").select("id, name, display_name").eq("id", current).maybeSingle();
          if (one) list.unshift(one as Community);
        }
        if (live) setCommunities(list);
      });
    return () => {
      live = false;
    };
  }, [supabase, userId, initial?.communityId]);

  const community = communities.find((c) => c.id === communityId);
  const blurbChars = [...blurb].length;

  async function submit() {
    const fields = {
      title,
      blurb,
      ...coverBody(cover),
      status,
      isNsfw,
      contentWarning,
      communityId,
    };
    const checked = normaliseStoryFields(fields);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const v = checked.value;
      const body = {
        title: v.title,
        blurb: v.blurb,
        status: v.status,
        isNsfw: v.isNsfw,
        contentWarning: v.contentWarning,
        communityId: v.communityId,
        coverUrl: v.coverUrl,
        coverAlt: v.coverAlt,
      };
      if (editing) {
        await storiesApi.update(api, storyId!, body);
        haptics.light();
        setSaved(true);
        onSaved?.();
      } else {
        const { id } = await storiesApi.create(api, body);
        haptics.light();
        onCreated?.(id);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 16 }}>
      <StoryCoverField value={cover} onChange={setCover} onBusy={setUploading} />

      <Field
        label={STORY_FORM_COPY.title}
        value={title}
        onChangeText={setTitle}
        maxLength={MAX_STORY_TITLE_LENGTH}
        placeholder={STORY_FORM_COPY.titlePlaceholder}
      />
      <Field
        label={`${STORY_FORM_COPY.blurb} · ${blurbChars}/${MAX_STORY_BLURB_LENGTH}`}
        value={blurb}
        onChangeText={setBlurb}
        multiline
        placeholder={STORY_FORM_COPY.blurbPlaceholder}
        error={blurbChars > MAX_STORY_BLURB_LENGTH ? `Blurb must be ${MAX_STORY_BLURB_LENGTH} characters or less` : null}
        style={{ minHeight: 100, textAlignVertical: "top" }}
      />

      <View style={{ gap: 8 }}>
        <Txt variant="label">{STORY_FORM_COPY.status}</Txt>
        <Segmented<StoryStatus>
          options={STORY_STATUSES.map((s) => ({ value: s, label: STORY_STATUS_LABELS[s] }))}
          value={status}
          onChange={setStatus}
        />
      </View>

      <Field
        label={STORY_FORM_COPY.contentWarning}
        value={contentWarning}
        onChangeText={setContentWarning}
        maxLength={MAX_STORY_CONTENT_WARNING_LENGTH}
        placeholder={STORY_FORM_COPY.contentWarningPlaceholder}
      />

      <Section>
        <ToggleRow label={STORY_FORM_COPY.nsfw} detail={STORY_FORM_COPY.nsfwHint} value={isNsfw} onChange={setIsNsfw} />
        {communities.length ? (
          <Row
            label={STORY_FORM_COPY.community}
            detail={community ? (community.display_name ?? community.name) : STORY_FORM_COPY.noCommunity}
            right={<Icon icon={IconChevronRight} tone="pencil" />}
            onPress={() => setPicking(true)}
          />
        ) : null}
      </Section>
      {communities.length ? <Txt variant="meta">{STORY_FORM_COPY.communityHint}</Txt> : null}

      <Txt variant="meta">{STORY_FORM_COPY.named}</Txt>

      {error ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}
      {saved ? (
        <Txt variant="small" tone="coral" accessibilityLiveRegion="polite">
          {STORY_FORM_COPY.saved}
        </Txt>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button
          label={editing ? STORY_FORM_COPY.save : STORY_FORM_COPY.create}
          kind="coral"
          size="lg"
          loading={busy}
          disabled={uploading}
          onPress={submit}
        />
        <Button label="Cancel" kind="secondary" size="lg" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      </View>

      <Sheet open={picking} onClose={() => setPicking(false)} title={STORY_FORM_COPY.community}>
        <Row
          label={STORY_FORM_COPY.noCommunity}
          tone={!communityId ? "coral" : "ink"}
          onPress={() => {
            setCommunityId(null);
            setPicking(false);
          }}
        />
        {communities.map((cm) => (
          <Row
            key={cm.id}
            label={cm.display_name ?? cm.name}
            detail={cm.name}
            tone={communityId === cm.id ? "coral" : "ink"}
            onPress={() => {
              haptics.selection();
              setCommunityId(cm.id);
              setPicking(false);
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}
