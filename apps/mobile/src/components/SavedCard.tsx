import { router } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";
import { SAVED_COPY, savedCardText, savedMeta, type SavedItem } from "@ostracon/shared/saved";
import { Tag } from "./PostBits";
import { PressScale, Txt } from "./ui";

/** A saved post, in Saved and in a collection. `action`: a button at its end. */
export function SavedCard({ item, action }: { item: SavedItem; action?: ReactNode }) {
  const c = useColors();
  const card = savedCardText(item);
  const meta = savedMeta(item);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        marginHorizontal: SPACE.screen,
        borderRadius: RADII.card,
        borderWidth: 1,
        borderColor: c.rule,
        backgroundColor: c.sheet,
      }}
    >
      <PressScale
        onPress={() => router.push(`/post/${item.postId}`)}
        accessibilityRole="link"
        accessibilityLabel={[card.heading, card.covered ? card.preview : null, meta, item.isNsfw ? SAVED_COPY.nsfw : null].filter(Boolean).join(", ")}
        containerStyle={{ flex: 1, minWidth: 0 }}
        style={{ gap: 4, padding: 16 }}
      >
        <Txt style={{ fontFamily: FONTS.serifSemibold, fontSize: 18, lineHeight: 23 }} numberOfLines={2}>
          {card.heading}
        </Txt>
        {card.preview ? (
          <Txt variant="small" tone="pencil" numberOfLines={2} style={card.covered ? { fontStyle: "italic" } : undefined}>
            {card.preview}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
          <Txt variant="meta">{meta}</Txt>
          {item.isNsfw ? <Tag label={SAVED_COPY.nsfw} solid /> : null}
        </View>
      </PressScale>
      {action ? <View style={{ padding: 4 }}>{action}</View> : null}
    </View>
  );
}
