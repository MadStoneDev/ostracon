import { webOnly } from "@/components/WebOnly";
import { useCallback, useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { friendlyError } from "@/api/http";
import { mutedWordsApi } from "@/api/muted-words";
import { IconPlus, IconX } from "@/components/icons";
import { KeyboardScroll } from "@/components/Keyboard";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ErrorNote, Icon, Loading, PressScale, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { viewCache } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import {
  MUTE_DURATION_OPTIONS,
  MUTED_WORD_MAX_LENGTH,
  MUTED_WORD_PLACEHOLDER,
  MUTED_WORDS_EMPTY,
  MUTED_WORDS_INTRO,
  mutedUntilLabel,
  mutedWordError,
  type MuteDuration,
  type MutedWord,
} from "@ostracon/shared/muted-words";

/** Kept views that muted words change: load them again next time. */
function forgetFiltered(userId: string) {
  for (const k of viewCache.keys(userId)) {
    if (k.startsWith("feed:") || k.startsWith("search") || k.startsWith("notifications")) viewCache.delete(userId, k);
  }
}

/**
 * Settings › Muted words (MutedWords.dc.html): add a word or phrase for a
 * time, remove it. The same list as the website's (GET/POST/DELETE
 * /api/muted-words); the server does the hiding.
 */
function MutedWords() {
  const { api, userId } = useSession();
  const c = useColors();
  const toast = useToast();
  const [words, setWords] = useState<MutedWord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phrase, setPhrase] = useState("");
  const [duration, setDuration] = useState<MuteDuration>("forever");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    mutedWordsApi
      .list(api)
      .then(setWords)
      .catch((e) => setLoadError(friendlyError(e)));
  }, [api]);
  useEffect(load, [load]);

  async function add() {
    if (busy) return;
    const invalid = mutedWordError(phrase);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const word = await mutedWordsApi.add(api, phrase, duration);
      haptics.light();
      setWords((prev) => [word, ...(prev ?? []).filter((w) => w.id !== word.id && w.phrase.toLowerCase() !== word.phrase.toLowerCase())]);
      setPhrase("");
      forgetFiltered(userId);
      toast(`Muted “${word.phrase}”`);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(word: MutedWord) {
    try {
      await mutedWordsApi.remove(api, word.id);
      setWords((prev) => (prev ?? []).filter((w) => w.id !== word.id));
      forgetFiltered(userId);
      toast(`Unmuted “${word.phrase}”`);
    } catch {
      toast("Couldn't unmute that. Try again.");
    }
  }

  return (
    <Screen>
      <TopBar back title="Muted words" search={false} />
      <KeyboardScroll contentContainerStyle={{ padding: SPACE.screen, paddingTop: 8, gap: 14, paddingBottom: 48 }}>
        <Txt variant="ui" tone="pencil">
          {MUTED_WORDS_INTRO}
        </Txt>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput
            value={phrase}
            onChangeText={(t) => {
              setPhrase(t);
              if (error) setError(null);
            }}
            placeholder={MUTED_WORD_PLACEHOLDER}
            accessibilityLabel={MUTED_WORD_PLACEHOLDER}
            placeholderTextColor={c.pencil}
            selectionColor={c.coral}
            maxLength={MUTED_WORD_MAX_LENGTH}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={add}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            maxFontSizeMultiplier={1.6}
            style={[
              { fontFamily: FONTS.sans, fontSize: 15 },
              {
                flex: 1,
                height: 46,
                color: c.ink,
                backgroundColor: c.sheet,
                borderWidth: focused ? 2 : 1,
                borderColor: error ? c.danger : focused ? c.coral : c.ruleStrong,
                borderRadius: RADII.input,
                paddingHorizontal: focused ? 13 : 14,
              },
            ]}
          />
          <PressScale
            onPress={add}
            accessibilityRole="button"
            accessibilityLabel="Add"
            accessibilityState={{ disabled: busy, busy }}
            style={{
              width: 46,
              height: 46,
              borderRadius: RADII.pill,
              backgroundColor: c.coral,
              alignItems: "center",
              justifyContent: "center",
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Icon icon={IconPlus} size={20} tone="onCoral" />
          </PressScale>
        </View>
        {error ? (
          <Txt variant="small" tone="danger" accessibilityRole="alert" style={{ marginTop: -6 }}>
            {error}
          </Txt>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }} accessibilityLabel="Mute for">
          <Txt variant="small" tone="pencil">
            Mute for
          </Txt>
          {MUTE_DURATION_OPTIONS.map((o) => {
            const on = duration === o.value;
            return (
              <PressScale
                key={o.value}
                onPress={() => {
                  haptics.selection();
                  setDuration(o.value);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                hitSlop={5}
                style={{
                  height: 34,
                  paddingHorizontal: 12,
                  borderRadius: RADII.pill,
                  borderWidth: 1,
                  borderColor: on ? c.ink : c.ruleStrong,
                  backgroundColor: on ? c.ink : "transparent",
                  justifyContent: "center",
                }}
              >
                <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, color: on ? c.paper : c.ink }}>
                  {o.label}
                </Txt>
              </PressScale>
            );
          })}
        </View>

        {loadError ? (
          <ErrorNote message={loadError} onRetry={load} />
        ) : words === null ? (
          <Loading />
        ) : (
          <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.rule, backgroundColor: c.sheet, overflow: "hidden" }}>
            {words.length === 0 ? (
              <Txt variant="ui" tone="pencil" style={{ padding: 14 }}>
                {MUTED_WORDS_EMPTY}
              </Txt>
            ) : (
              words.map((w, i) => (
                <View
                  key={w.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 54,
                    paddingLeft: 14,
                    paddingRight: 6,
                    borderTopWidth: i === 0 ? 0 : 1,
                    borderTopColor: c.sand,
                  }}
                >
                  <View style={{ flex: 1, paddingVertical: 6 }}>
                    <Txt variant="uiStrong">{w.phrase}</Txt>
                    <Txt variant="meta">{mutedUntilLabel(w.expiresAt)}</Txt>
                  </View>
                  <PressScale
                    onPress={() => remove(w)}
                    accessibilityRole="button"
                    accessibilityLabel={`Unmute ${w.phrase}`}
                    style={{ width: 44, height: 44, borderRadius: RADII.pill, alignItems: "center", justifyContent: "center" }}
                  >
                    <Icon icon={IconX} size={18} tone="pencil" />
                  </PressScale>
                </View>
              ))
            )}
          </View>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

export default webOnly("muted_words", "Muted words", MutedWords);
