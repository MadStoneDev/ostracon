import { webOnly } from "@/components/WebOnly";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardScroll } from "@/components/Keyboard";
import { TopBar } from "@/components/TopBar";
import { Button, Field, Loading, Screen, Section, Segmented, Txt } from "@/components/ui";
import { saveLabel, useSettings } from "@/hooks/useSettings";
import { HIDDEN_TAG, filteredTagEntries, normaliseTag, tagError } from "@/lib/settings";
import { appSafeTags } from "@/lib/tags";
import { useSession } from "@/state/accounts";
import { SPACE } from "@/theme/tokens";
import { SETTINGS } from "@ostracon/shared/account-copy";
import {
  TAG_CATEGORY_DESC,
  TAG_CATEGORY_LABELS,
  TAG_CATEGORY_ORDER,
  TAG_FILTERS,
  TAG_MODE_OPTIONS,
  tagModeFor,
  withTagMode,
  type TagCategory,
  type TagMode,
} from "@ostracon/shared/tag-filters";

type SensitiveTag = { slug: string; tag: string; category: TagCategory; description: string | null };
type AddMode = Exclude<TagMode, "allow">;

const ADD_MODES = TAG_MODE_OPTIONS.filter((o): o is { value: AddMode; label: string } => o.value !== "allow");

/**
 * Blocked & muted tags, as on the web (packages/shared/src/tag-filters.ts):
 * the sensitive tags by category, then other tags typed in, each Show /
 * Collapse / Hide. Adult tags ("kink" and the blocked terms) aren't listed
 * to pick from, but can be typed in and changed or removed like any other
 * (F.34), without the adult-content setting: on the list they show as
 * "Hidden tag" until tapped.
 */
function Tags() {
  const { supabase } = useSession();
  const { settings, status, update } = useSettings();
  /** The sensitive tags the app may show, and the slugs of every sensitive tag (adult ones included). */
  const [tags, setTags] = useState<SensitiveTag[] | null>(null);
  const [allSlugs, setAllSlugs] = useState<Set<string>>(new Set());
  /** The tags couldn't be read: which are adult isn't known, so every one on the lists starts hidden. */
  const [tagsFailed, setTagsFailed] = useState(false);
  const [text, setText] = useState("");
  const [addMode, setAddMode] = useState<AddMode>("block");
  const [error, setError] = useState<string | null>(null);
  /** Hidden tags the reader has tapped to see, this visit only. */
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const blocklist = settings.content_tag_blocklist;
  const mutelist = settings.content_tag_mutelist;

  useEffect(() => {
    let live = true;
    supabase
      .from("tags")
      .select("slug, tag, category, description")
      .eq("is_sensitive", true)
      .order("tag")
      .then(({ data, error: loadError }) => {
        if (!live) return;
        setTagsFailed(!!loadError);
        const rows = ((data ?? []) as SensitiveTag[]).filter(
          (t) => !!t.slug && !!t.tag && (TAG_CATEGORY_ORDER as readonly string[]).includes(t.category),
        );
        setAllSlugs(new Set(rows.map((t) => t.slug)));
        setTags(appSafeTags(rows));
      });
    return () => {
      live = false;
    };
  }, [supabase]);

  function setMode(slug: string, mode: TagMode) {
    const lists = withTagMode(slug, mode, blocklist, mutelist);
    update({ content_tag_blocklist: lists.blocklist, content_tag_mutelist: lists.mutelist });
  }

  function add() {
    const e = tagError(text, blocklist, mutelist);
    if (e) {
      setError(e);
      return;
    }
    setMode(normaliseTag(text), addMode);
    setText("");
    setError(null);
  }

  const grouped = TAG_CATEGORY_ORDER.map((cat) => ({ cat, items: (tags ?? []).filter((t) => t.category === cat) })).filter(
    (g) => g.items.length > 0,
  );
  // The tags on the lists that aren't picked from the categories above:
  // the typed-in ones, and adult category tags. Explicit ones are hidden
  // until tapped.
  const shownSlugs = new Set((tags ?? []).map((t) => t.slug));
  const adultSlugs = new Set((tagsFailed ? [...blocklist, ...mutelist] : [...allSlugs]).filter((s) => !shownSlugs.has(s)));
  const others = tags ? filteredTagEntries([...new Set([...blocklist, ...mutelist])].filter((s) => !shownSlugs.has(s)), adultSlugs) : [];

  function toggleReveal(slug: string) {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  const modeRow = (slug: string, label: string, description?: string | null, hidden = false) => {
    const open = revealed.has(slug);
    const shown = hidden && !open ? HIDDEN_TAG.label : label;
    return (
    <View key={slug} style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
      {hidden ? (
        <Pressable
          onPress={() => toggleReveal(slug)}
          accessibilityRole="button"
          accessibilityLabel={shown}
          accessibilityHint={open ? undefined : HIDDEN_TAG.hint}
          accessibilityState={{ expanded: open }}
          hitSlop={6}
          style={{ gap: 2 }}
        >
          <Txt variant="ui" tone={open ? "ink" : "pencil"} style={open ? undefined : { fontStyle: "italic" }}>
            {shown}
          </Txt>
          <Txt variant="meta">{open ? HIDDEN_TAG.hide : HIDDEN_TAG.show}</Txt>
        </Pressable>
      ) : (
      <View style={{ gap: 2 }}>
        <Txt variant="ui">{label}</Txt>
        {description ? (
          <Txt variant="meta" numberOfLines={1}>
            {description}
          </Txt>
        ) : null}
      </View>
      )}
      <View accessibilityLabel={TAG_FILTERS.modeAria(shown)}>
        <Segmented<TagMode> options={TAG_MODE_OPTIONS} value={tagModeFor(slug, blocklist, mutelist)} onChange={(m) => setMode(slug, m)} />
      </View>
    </View>
    );
  };

  return (
    <Screen>
      <TopBar back title={SETTINGS.tags} search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, gap: 18, paddingBottom: 48 }}>
        <Txt variant="ui" tone="pencil">
          {TAG_FILTERS.intro}
        </Txt>
        {tags === null ? (
          <Loading label={TAG_FILTERS.loading} />
        ) : (
          grouped.map(({ cat, items }) => (
            <View key={cat} style={{ gap: 8 }}>
              <View style={{ paddingHorizontal: 4, gap: 2 }}>
                <Txt variant="label">{TAG_CATEGORY_LABELS[cat]}</Txt>
                <Txt variant="meta">{TAG_CATEGORY_DESC[cat]}</Txt>
              </View>
              <Section>{items.map((t) => modeRow(t.slug, t.tag, t.description))}</Section>
            </View>
          ))
        )}

        <View style={{ gap: 8 }}>
          <View style={{ paddingHorizontal: 4, gap: 2 }}>
            <Txt variant="label">{TAG_FILTERS.otherTitle}</Txt>
            <Txt variant="meta">{TAG_FILTERS.otherDesc}</Txt>
          </View>
          <Section footer={saveLabel(status)}>
            <View style={{ padding: 12, gap: 10 }}>
              <Field
                label={TAG_FILTERS.addLabel}
                value={text}
                onChangeText={(t) => {
                  setText(t);
                  setError(null);
                }}
                placeholder={TAG_FILTERS.addPlaceholder}
                autoCapitalize="none"
                autoCorrect={false}
                onSubmitEditing={add}
                returnKeyType="done"
                maxLength={60}
                error={error}
              />
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Segmented<AddMode> options={ADD_MODES} value={addMode} onChange={setAddMode} />
                </View>
                <Button label={TAG_FILTERS.add} onPress={add} />
              </View>
            </View>
            {others.length ? (
              others.map((t) => modeRow(t.slug, `#${t.slug}`, null, t.hidden))
            ) : (
              <Txt variant="ui" tone="pencil" style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
                {TAG_FILTERS.none}
              </Txt>
            )}
          </Section>
        </View>
      </KeyboardScroll>
    </Screen>
  );
}

export default webOnly("tags", SETTINGS.tags, Tags);
