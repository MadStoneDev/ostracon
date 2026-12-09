import * as WebBrowser from "expo-web-browser";
import { Fragment, type ReactNode } from "react";
import { Linking, Text } from "react-native";
import { parseBio, type BioInline } from "@ostracon/shared/bio";
import { Txt } from "@/components/ui";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";

/**
 * A bio with its formatting (packages/shared/src/bio.ts): bold, italic,
 * strikethrough, links, line breaks and empty lines. Text only: nothing in
 * a bio becomes markup. Links open outside the app, in the browser (the
 * web's rel="nofollow ugc noopener" has no app equivalent: nothing is
 * passed along).
 */
export function BioText({ bio, numberOfLines }: { bio: string | null | undefined; numberOfLines?: number }) {
  const c = useColors();
  const lines = parseBio(bio);
  if (!lines.length) return null;

  function open(href: string) {
    WebBrowser.openBrowserAsync(href).catch(() => Linking.openURL(href).catch(() => {}));
  }

  function render(nodes: BioInline[], key: string): ReactNode[] {
    return nodes.map((n, i) => {
      const k = `${key}.${i}`;
      switch (n.type) {
        case "text":
          return <Fragment key={k}>{n.text}</Fragment>;
        case "bold":
          return (
            <Text key={k} style={{ fontFamily: FONTS.sansSemibold }}>
              {render(n.children, k)}
            </Text>
          );
        case "italic":
          return (
            <Text key={k} style={{ fontStyle: "italic" }}>
              {render(n.children, k)}
            </Text>
          );
        case "strike":
          return (
            <Text key={k} style={{ textDecorationLine: "line-through" }}>
              {render(n.children, k)}
            </Text>
          );
        case "link":
          return (
            <Text
              key={k}
              accessibilityRole="link"
              accessibilityHint="Opens in your browser"
              onPress={() => open(n.href)}
              style={{ color: c.coralInk, textDecorationLine: "underline" }}
            >
              {render(n.children, k)}
            </Text>
          );
      }
    });
  }

  return (
    <Txt variant="ui" style={{ fontSize: 15, lineHeight: 22.5 }} numberOfLines={numberOfLines}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 ? "\n" : null}
          {line.length ? render(line, String(i)) : null}
        </Fragment>
      ))}
    </Txt>
  );
}
