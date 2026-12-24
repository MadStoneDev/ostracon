import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { useColors } from "@/theme/theme";
import { RADII, SPACE } from "@/theme/tokens";
import { COLLECTIONS_COPY, collectionCountLabel, type Collection, type CollectionsList } from "@ostracon/shared/collections";
import { PROFILE_COLOURS, PROFILE_COLOUR_IDS } from "@ostracon/shared/profile-colours";
import { IconBookmarkFilled, IconChevronRight } from "./icons";
import { NewCollection } from "./NewCollection";
import { Card, Divider, Icon, Txt } from "./ui";

/**
 * Collections at the top of Saved (PlusStories.dc.html, as the web's): a row
 * each, then "New collection". Nothing at all for someone without Ostracon+
 * who never had any; read-only once it has ended.
 */
export function CollectionsSection({ list, onCreated }: { list: CollectionsList; onCreated: (made: Collection) => void }) {
  const c = useColors();
  const { collections, readOnly } = list;
  if (readOnly && collections.length === 0) return null;
  return (
    <View style={{ paddingHorizontal: SPACE.screen, paddingBottom: 20, gap: 8 }}>
      <Txt variant="label" accessibilityRole="header">
        {COLLECTIONS_COPY.title}
      </Txt>
      <Txt variant="meta">{readOnly ? COLLECTIONS_COPY.readOnly : collections.length ? COLLECTIONS_COPY.private : COLLECTIONS_COPY.none}</Txt>
      {collections.length ? (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {collections.map((x, i) => {
            const scheme = PROFILE_COLOURS[PROFILE_COLOUR_IDS[i % PROFILE_COLOUR_IDS.length]];
            return (
              <View key={x.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable
                  onPress={() => router.push(`/collection/${x.id}`)}
                  accessibilityRole="link"
                  accessibilityLabel={`${x.name}, ${collectionCountLabel(x.count)}`}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 68,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    backgroundColor: pressed ? c.sand : "transparent",
                  })}
                >
                  <View style={{ width: 44, height: 44, borderRadius: RADII.input, alignItems: "center", justifyContent: "center", backgroundColor: scheme.light }}>
                    <Icon icon={IconBookmarkFilled} size={20} color={scheme.id === "ink" ? "#FDFCFA" : "#1F1D1B"} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="uiStrong" numberOfLines={1}>
                      {x.name}
                    </Txt>
                    <Txt variant="meta">{collectionCountLabel(x.count)}</Txt>
                  </View>
                  <Icon icon={IconChevronRight} size={18} tone="pencil" />
                </Pressable>
              </View>
            );
          })}
        </Card>
      ) : null}
      {readOnly ? null : <NewCollection onCreated={onCreated} />}
    </View>
  );
}
