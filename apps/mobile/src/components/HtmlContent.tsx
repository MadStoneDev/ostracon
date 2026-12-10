import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { splitMentions } from "@ostracon/shared/mentions";
import { Text, View, type TextStyle } from "react-native";
import type { Block, Inline } from "@/lib/html";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";

/** Post, comment and chapter text from parsed editor HTML (src/lib/html.ts). */
export function HtmlContent({
  blocks,
  size = 18,
  lineHeight = 1.6,
  selectable,
}: {
  blocks: Block[];
  size?: number;
  lineHeight?: number;
  selectable?: boolean;
}) {
  const c = useColors();
  const base: TextStyle = { fontFamily: FONTS.serif, fontSize: size, lineHeight: size * lineHeight, color: c.ink };

  const inline = (runs: Inline[], key: string) =>
    runs.map((r, i) => {
      const deco = [r.underline || r.href ? "underline" : "", r.strike ? "line-through" : ""].filter(Boolean).join(" ");
      const style: TextStyle = {
        ...(r.bold ? { fontFamily: FONTS.serifSemibold } : r.italic ? { fontFamily: FONTS.serifItalic } : {}),
        ...(deco ? { textDecorationLine: deco as TextStyle["textDecorationLine"] } : {}),
        ...(r.code ? { fontFamily: FONTS.sans, fontSize: size * 0.85, backgroundColor: c.sand } : {}),
        ...(r.href ? { color: c.coralInk } : {}),
      };
      // "@name" in plain text opens that profile (F.23).
      const parts = r.href || r.code ? null : splitMentions(r.text);
      if (parts && parts.some((p) => p.type === "mention")) {
        return (
          <Text key={`${key}-${i}`} style={style}>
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
          key={`${key}-${i}`}
          style={style}
          accessibilityRole={r.href ? "link" : undefined}
          onPress={r.href ? () => WebBrowser.openBrowserAsync(r.href!) : undefined}
        >
          {r.text}
        </Text>
      );
    });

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
              style={[base, { fontFamily: FONTS.serifSemibold, fontSize: size * (b.level === 1 ? 1.35 : b.level === 2 ? 1.2 : 1.08), lineHeight: size * 1.35 }]}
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
