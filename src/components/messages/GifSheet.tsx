import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { searchGifs, type Gif } from "@/api/messages";
import { GIPHY_KEY } from "@/config";
import { useColors } from "@/theme/theme";
import { FONTS, RADII } from "@/theme/tokens";
import { Loading, Sheet, Txt } from "../ui";

/** Pick a GIF from Giphy (pg-13, as the web). */
export function GifSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (gif: Gif) => void }) {
  const c = useColors();
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = setTimeout(() => {
      searchGifs(q.trim())
        .then((g) => live && setGifs(g))
        .catch(() => live && setGifs([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, open]);

  return (
    <Sheet open={open} onClose={onClose} title="GIFs">
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search GIFs"
        placeholderTextColor={c.pencil}
        accessibilityLabel="Search GIFs"
        style={{ height: 44, borderRadius: RADII.input, borderWidth: 1, borderColor: c.rule, paddingHorizontal: 12, fontFamily: FONTS.sans, fontSize: 16, color: c.ink }}
      />
      {!GIPHY_KEY ? (
        <Txt variant="meta" style={{ paddingVertical: 16 }}>
          GIFs need EXPO_PUBLIC_GIPHY_API_KEY.
        </Txt>
      ) : gifs === null ? (
        <Loading />
      ) : (
        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 10 }}>
          {gifs.map((g) => (
            <Pressable key={g.id} onPress={() => onPick(g)} accessibilityRole="button" accessibilityLabel="Send this GIF">
              <Image source={{ uri: g.preview }} style={{ width: 104, height: 104, borderRadius: 8, backgroundColor: c.sand }} contentFit="cover" autoplay />
            </Pressable>
          ))}
          {gifs.length === 0 ? <Txt variant="meta">No GIFs found.</Txt> : null}
        </ScrollView>
      )}
      <View style={{ alignItems: "flex-end", paddingTop: 8 }}>
        <Txt variant="meta">Powered by GIPHY</Txt>
      </View>
    </Sheet>
  );
}
