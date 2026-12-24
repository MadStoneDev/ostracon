import { Geist_400Regular_Italic } from "@expo-google-fonts/geist/400Regular_Italic";
import { Literata_400Regular } from "@expo-google-fonts/literata/400Regular";
import { Literata_400Regular_Italic } from "@expo-google-fonts/literata/400Regular_Italic";
import { Literata_500Medium } from "@expo-google-fonts/literata/500Medium";
import { Literata_600SemiBold } from "@expo-google-fonts/literata/600SemiBold";
import { useFonts } from "expo-font";
import { ApiError } from "@/api/http";
import { readerStyleApi, type ReaderStyleAnswer } from "@/api/plus";
import { useToast } from "@/components/toast";
import { READING_FONTS } from "@/lib/reader-style";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { DEFAULT_READER_STYLE, READER_STYLE_COPY, shownReaderStyle, type ReaderStyle } from "@ostracon/shared/reader-style";

/**
 * The chapter reader's theme and font (Ostracon+): what the server says
 * (the default for anyone without it), from the last visit at once. The
 * extra font files load with the reader, not with the app.
 */
export function useReaderStyle() {
  const { api, userId } = useSession();
  const toast = useToast();
  const saved = useCached<ReaderStyleAnswer>(userId, "reader-style", () => readerStyleApi.get(api));
  const [fontsLoaded, fontsFailed] = useFonts({
    Geist_400Regular_Italic,
    Literata_400Regular,
    Literata_400Regular_Italic,
    Literata_500Medium,
    Literata_600SemiBold,
  });
  const allowed = saved.data?.allowed === true;
  const style = shownReaderStyle(saved.data, allowed);

  /** Shown at once, then saved; put back if the server refuses. */
  async function change(next: Partial<ReaderStyle>) {
    const before = saved.data;
    saved.mutate((s) => ({ ...(s ?? { ...DEFAULT_READER_STYLE, allowed: true }), ...next }));
    try {
      await readerStyleApi.save(api, next);
    } catch (e) {
      saved.mutate(() => before);
      const ended = e instanceof ApiError && e.body.code === "plus_required";
      toast(ended ? e.message : READER_STYLE_COPY.failed);
      if (ended) void saved.refresh();
    }
  }

  return {
    allowed,
    style,
    // If the files can't be read, the app's own reading font.
    fonts: READING_FONTS[fontsLoaded ? style.font : DEFAULT_READER_STYLE.font],
    /** Known, or known to be unavailable: the text won't change under the reader. */
    ready: (!!saved.data || !!saved.error) && (style.font === DEFAULT_READER_STYLE.font || fontsLoaded || !!fontsFailed),
    change,
  };
}
