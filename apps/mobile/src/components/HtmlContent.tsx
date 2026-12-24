import { router } from "expo-router";
import { splitMentions } from "@ostracon/shared/mentions";
import { useState } from "react";
import { Text, View, type TextStyle } from "react-native";
import { SPOILER_COPY } from "@ostracon/shared/rich-text";
import { withSpoilers, type Block, type Inline } from "@/lib/html";
import { openLink } from "@/lib/open";
import { READING_FONTS, type ReadingFonts } from "@/lib/reader-style";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";

/**
 * Post, comment and chapter text from parsed editor HTML (src/lib/html.ts).
 * `||spoilers||` show as an ink bar until tapped, as on the web (F.27).
 */
export function HtmlContent({
  blocks,
  size = 18,
  lineHeight = 1.6,
  selectable,
  fonts = READING_FONTS.newsreader,
}: {
  blocks: Block[];
  size?: number;
  lineHeight?: number;
  selectable?: boolean;
  /** The reading font (the chapter reader's choice, Ostracon+). */
  fonts?: ReadingFonts;
}) {
  const c = useColors();
  const base: TextStyle = { fontFamily: fonts.regular, fontSize: size, lineHeight: size * lineHeight, color: c.ink };
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Runs, with each spoiler's runs gathered into one tappable span. */
  const inline = (runs: Inline[], key: string) => {
    const out: React.ReactNode[] = [];
    const marked = withSpoilers(runs);
    for (let i = 0; i < marked.length; ) {
      const id = marked[i].spoiler;
      if (!id) {
        out.push(renderRun(marked[i], `${key}-${i}`));
        i++;
        continue;
      }
      let j = i;
      while (j < marked.length && marked[j].spoiler === id) j++;
      const group = marked.slice(i, j);
      const spoilerKey = `${key}-s${id}`;
      const open = revealed.has(spoilerKey);
      out.push(
        open ? (
          <Text
            key={spoilerKey}
            onPress={() => toggle(spoilerKey)}
            accessibilityRole="button"
            accessibilityHint={SPOILER_COPY.hideHint}
            style={{ backgroundColor: c.sand }}
          >
            {group.map((r, k) => renderRun(r, `${spoilerKey}-${k}`))}
          </Text>
        ) : (
          <Text
            key={spoilerKey}
            onPress={() => toggle(spoilerKey)}
            accessibilityRole="button"
            accessibilityLabel={SPOILER_COPY.hidden}
            accessibilityHint={SPOILER_COPY.revealHint}
            style={{ backgroundColor: c.ink, color: c.ink }}
          >
            {group.map((r) => r.text).join("")}
          </Text>
        ),
      );
      i = j;
    }
    return out;
  };

  function renderRun(r: Inline, runKey: string) {
    const deco = [r.underline || r.href ? "underline" : "", r.strike ? "line-through" : ""].filter(Boolean).join(" ");
    const style: TextStyle = {
      ...(r.bold ? { fontFamily: fonts.semibold } : r.italic ? { fontFamily: fonts.italic } : {}),
      ...(deco ? { textDecorationLine: deco as TextStyle["textDecorationLine"] } : {}),
      ...(r.code ? { fontFamily: FONTS.sans, fontSize: size * 0.85, backgroundColor: c.sand } : {}),
      ...(r.href ? { color: c.coralInk } : {}),
    };
    // "@name" in plain text opens that profile (F.23).
    const parts = r.href || r.code ? null : splitMentions(r.text);
    if (parts && parts.some((p) => p.type === "mention")) {
      return (
        <Text key={runKey} style={style}>
          {parts.map((p, j) =>
            p.type === "mention" ? (
              <Text
                key={j}
                style={{ color: c.coralInk }}
                accessibilityRole="link"
                onPress={() => router.push(`/profile/${p.username}`)}
              >
                {p.text}
              </Text>
            ) : (
              p.text
            ),
          )}
        </Text>
      );
    }
    return (
      <Text
        key={runKey}
        style={style}
        accessibilityRole={r.href ? "link" : undefined}
        onPress={r.href ? () => openLink(r.href!) : undefined}
      >
        {r.text}
      </Text>
    );
  }

  const render = (list: Block[], prefix: string): React.ReactNode[] =>
    list.map((b, i) => {
      const key = `${prefix}${i}`;
      switch (b.type) {
        case "paragraph":
          return (
            <Text key={key} style={base} selectable={selectable} maxFontSizeMultiplier={2}>
              {inline(b.inlines, key)}
            </Text>
          );
        case "heading":
          return (
            <Text
              key={key}
              accessibilityRole="header"
              selectable={selectable}
              style={[base, { fontFamily: fonts.semibold, fontSize: size * (b.level === 1 ? 1.35 : b.level === 2 ? 1.2 : 1.08), lineHeight: size * 1.35 }]}
            >
              {inline(b.inlines, key)}
            </Text>
          );
        case "quote":
          return (
            <View key={key} style={{ borderLeftWidth: 3, borderLeftColor: c.rule, paddingLeft: 12, gap: 10 }}>
              {render(b.blocks, `${key}q`)}
            </View>
          );
        case "list":
          return (
            <View key={key} style={{ gap: 4 }}>
              {b.items.map((item, j) => (
                <View key={j} style={{ flexDirection: "row", gap: 8 }}>
                  <Text style={[base, { color: c.pencil, minWidth: 18 }]}>{b.ordered ? `${j + 1}.` : "•"}</Text>
                  <Text style={[base, { flex: 1 }]} selectable={selectable}>
                    {inline(item, `${key}-${j}`)}
                  </Text>
                </View>
              ))}
            </View>
          );
        case "code":
          return (
            <Text
              key={key}
              selectable={selectable}
              style={{ fontFamily: FONTS.sans, fontSize: size * 0.8, lineHeight: size * 1.2, color: c.ink, backgroundColor: c.sand, padding: 10, borderRadius: 10 }}
            >
              {b.text}
            </Text>
          );
        case "rule":
          return <View key={key} style={{ height: 1, backgroundColor: c.rule, marginVertical: 6 }} />;
      }
    });

  return <View style={{ gap: size * 0.75 }}>{render(blocks, "b")}</View>;
}
