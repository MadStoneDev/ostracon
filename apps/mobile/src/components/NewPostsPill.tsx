import { newPostsLabel } from "@ostracon/shared/feed-refresh";
import { FadeIn, PressScale, Txt } from "@/components/ui";
import { useColors } from "@/theme/theme";
import { RADII } from "@/theme/tokens";

/**
 * "N new posts" at the top of a list (F.20): new posts found in the
 * background wait here instead of moving the list. Tapping brings them in.
 */
export function NewPostsPill({ count, onPress, top = 8 }: { count: number; onPress: () => void; top?: number }) {
  const c = useColors();
  const label = newPostsLabel(count);
  if (!label) return null;
  return (
    <FadeIn style={{ position: "absolute", top, alignSelf: "center", zIndex: 2 }}>
      <PressScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityHint="Shows the new posts at the top"
        style={{ backgroundColor: c.ink, borderRadius: RADII.pill, paddingHorizontal: 16, height: 38, justifyContent: "center" }}
      >
        <Txt variant="small" tone="paper">
          {label}
        </Txt>
      </PressScale>
    </FadeIn>
  );
}
