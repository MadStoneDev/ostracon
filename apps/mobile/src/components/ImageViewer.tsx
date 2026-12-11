import { Image, type ImageContentFit } from "expo-image";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ALT_BADGE } from "@ostracon/shared/uploads";
import { closesOnRelease, isSwipeDown, isSwipeSideways, sidewaysStep } from "@/lib/swipe";
import {
  DOUBLE_TAP_MS,
  canSwipeToClose,
  clampPan,
  distance,
  doubleTapScale,
  imageLabel,
  pinchScale,
  type Point,
} from "@/lib/zoom";
import { useTheme } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";
import { IconX } from "./icons";

/**
 * The full-screen image viewer (DESIGN.md Images): black, the image fitted
 * to the screen. Pinch to zoom (two fingers), double tap to zoom in or back
 * out, drag to look around while zoomed, swipe down to close at 1x (or the
 * X, or Android's back). The alt text, if any, is shown at the bottom and
 * is the image's accessible name. Built on PanResponder: no native module.
 *
 * A set (profile photos, F.25): pass `count`, `index` and `onNavigate`;
 * swipe sideways at 1x to move through them, with "Photo 2 of 5" at the
 * top. `actions` sit beside the X (Report photo).
 */
export function ImageViewer({
  uri,
  alt,
  label = "Image",
  open,
  onClose,
  count = 1,
  index = 0,
  onNavigate,
  counterLabel,
  actions,
}: {
  count?: number;
  index?: number;
  onNavigate?: (index: number) => void;
  counterLabel?: string;
  actions?: ReactNode;
  uri: string;
  alt?: string | null;
  /** What the image is, when it has no alt text ("Photo", "Banner"). */
  label?: string;
  open: boolean;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useTheme();
  const [scale] = useState(() => new Animated.Value(1));
  const [pan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [drop] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(0));
  const [g] = useState(newGesture);

  useEffect(() => {
    if (!open) return;
    Object.assign(g, newGesture());
    scale.setValue(1);
    pan.setValue({ x: 0, y: 0 });
    drop.setValue(0);
    slide.setValue(0);
  }, [open, g, scale, pan, drop, slide]);

  const handlers = useMemo(
    () =>
      zoomResponder(g, { scale, pan, drop, slide }, { width, height }, reduceMotion, onClose, (step) => {
        const next = index + step;
        if (!onNavigate || next < 0 || next >= count) return false;
        onNavigate(next);
        return true;
      }),
    [g, scale, pan, drop, slide, width, height, reduceMotion, onClose, index, count, onNavigate],
  );

  const name = imageLabel(alt, label);
  const backdrop = drop.interpolate({ inputRange: [0, 300], outputRange: [1, 0.4], extrapolate: "clamp" });

  return (
    <Modal
      visible={open}
      transparent
      animationType={reduceMotion ? "none" : "fade"}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Animated.View style={{ flex: 1, backgroundColor: "#000", opacity: backdrop }} accessibilityViewIsModal>
        <Animated.View
          {...handlers.panHandlers}
          style={{ flex: 1, transform: [{ translateY: drop }, { translateX: slide }] }}
          accessible
          accessibilityRole="image"
          accessibilityLabel={counterLabel ? `${counterLabel}. ${name}` : name}
          accessibilityHint={
            count > 1 ? "Swipe sideways for the next photo. Swipe down to close." : "Pinch or double tap to zoom. Swipe down to close."
          }
          accessibilityActions={count > 1 ? [{ name: "increment" }, { name: "decrement" }] : undefined}
          onAccessibilityAction={(e) => {
            const step = e.nativeEvent.actionName === "increment" ? 1 : -1;
            const next = index + step;
            if (onNavigate && next >= 0 && next < count) onNavigate(next);
          }}
        >
          <Animated.View
            style={{ flex: 1, transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }] }}
          >
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" accessibilityIgnoresInvertColors />
          </Animated.View>
        </Animated.View>
        <View style={{ position: "absolute", top: insets.top + 4, left: 12, right: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {counterLabel ? (
            <Text
              style={{ color: "#F6F3EE", fontFamily: FONTS.sans, fontSize: 14, opacity: 0.85 }}
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              {counterLabel}
            </Text>
          ) : null}
          <View style={{ flex: 1 }} />
          {actions}
          <CloseOnDark onPress={onClose} />
        </View>
        {alt?.trim() ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: 20,
              paddingTop: 14,
              paddingBottom: insets.bottom + 16,
              backgroundColor: "rgba(0,0,0,0.6)",
            }}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Text style={{ color: "#F6F3EE", fontFamily: FONTS.sans, fontSize: 15, lineHeight: 21 }}>{alt.trim()}</Text>
          </View>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

type Gesture = {
  scale: number;
  offset: Point;
  startScale: number;
  startDistance: number;
  startOffset: Point;
  pinching: boolean;
  moved: boolean;
  lastTap: number;
};

const newGesture = (): Gesture => ({
  scale: 1,
  offset: { x: 0, y: 0 },
  startScale: 1,
  startDistance: 0,
  startOffset: { x: 0, y: 0 },
  pinching: false,
  moved: false,
  lastTap: 0,
});

/** Pinch (two fingers), pan when zoomed, double tap, swipe down at 1x. */
function zoomResponder(
  g: Gesture,
  v: { scale: Animated.Value; pan: Animated.ValueXY; drop: Animated.Value; slide: Animated.Value },
  box: { width: number; height: number },
  reduceMotion: boolean,
  onClose: () => void,
  /** Move through a set; false when there's nothing that way. */
  onStep: (step: -1 | 1) => boolean,
) {
  const animate = (toScale: number, toOffset: Point) => {
    g.scale = toScale;
    g.offset = toOffset;
    if (reduceMotion) {
      v.scale.setValue(toScale);
      v.pan.setValue(toOffset);
      return;
    }
    Animated.parallel([
      Animated.spring(v.scale, { toValue: toScale, useNativeDriver: true, bounciness: 0 }),
      Animated.spring(v.pan, { toValue: toOffset, useNativeDriver: true, bounciness: 0 }),
    ]).start();
  };
  const settleDrop = () => {
    Animated.spring(v.drop, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    Animated.spring(v.slide, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
  };
  const touches = (e: GestureResponderEvent): Point[] => e.nativeEvent.touches.map((t) => ({ x: t.pageX, y: t.pageY }));
  const startPinch = (t: Point[]) => {
    g.pinching = true;
    g.startScale = g.scale;
    g.startDistance = distance(t[0], t[1]);
  };

  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      g.moved = false;
      g.pinching = false;
      g.startOffset = g.offset;
      const t = touches(e);
      if (t.length >= 2) startPinch(t);
    },
    onPanResponderMove: (e, s) => {
      const t = touches(e);
      if (Math.abs(s.dx) > 6 || Math.abs(s.dy) > 6) g.moved = true;
      if (t.length >= 2) {
        g.moved = true;
        if (!g.pinching) {
          startPinch(t);
          return;
        }
        const next = pinchScale(g.startScale, g.startDistance, distance(t[0], t[1]));
        g.scale = next;
        v.scale.setValue(next);
        g.offset = clampPan(g.offset, next, box);
        v.pan.setValue(g.offset);
        return;
      }
      if (g.pinching) return;
      if (!canSwipeToClose(g.scale)) {
        g.offset = clampPan({ x: g.startOffset.x + s.dx, y: g.startOffset.y + s.dy }, g.scale, box);
        v.pan.setValue(g.offset);
      } else if (isSwipeDown(s.dx, s.dy)) {
        v.drop.setValue(Math.max(0, s.dy));
      } else if (isSwipeSideways(s.dx, s.dy)) {
        v.slide.setValue(s.dx);
      }
    },
    onPanResponderRelease: (_e, s) => {
      if (g.pinching) {
        g.pinching = false;
        const back = g.scale < 1.05;
        animate(back ? 1 : g.scale, back ? { x: 0, y: 0 } : clampPan(g.offset, g.scale, box));
        return;
      }
      if (!g.moved) {
        // A tap: two quick ones zoom in (or back out).
        const now = Date.now();
        if (now - g.lastTap < DOUBLE_TAP_MS) {
          g.lastTap = 0;
          animate(doubleTapScale(g.scale), { x: 0, y: 0 });
        } else {
          g.lastTap = now;
        }
        return;
      }
      if (canSwipeToClose(g.scale) && closesOnRelease(s.dy, s.vy)) {
        onClose();
        return;
      }
      if (canSwipeToClose(g.scale) && isSwipeSideways(s.dx, s.dy)) {
        const step = sidewaysStep(s.dx, s.vx);
        if (step && onStep(step)) {
          v.slide.setValue(0);
          v.drop.setValue(0);
          return;
        }
      }
      settleDrop();
    },
    onPanResponderTerminate: () => {
      g.pinching = false;
      settleDrop();
    },
  });
}

/** The close X, light on the black viewer. */
function CloseOnDark({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={6}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" }}
    >
      <IconX size={22} color="#F6F3EE" strokeWidth={1.5} />
    </Pressable>
  );
}

/** The small "ALT" badge on an image that has alt text. */
export function AltBadge() {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        position: "absolute",
        left: 6,
        bottom: 6,
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: "rgba(23,21,19,0.72)",
      }}
    >
      <Text style={{ color: "#F6F3EE", fontFamily: FONTS.sansSemibold, fontSize: 10, letterSpacing: 0.4 }}>
        {ALT_BADGE}
      </Text>
    </View>
  );
}

/**
 * An image that opens the viewer when tapped, with the "ALT" badge when it
 * has alt text (read by screen readers as its name).
 */
export function TappableImage({
  uri,
  alt,
  label,
  style,
  imageStyle,
  contentFit = "cover",
  autoplay,
  children,
  badge = true,
  onLongPress,
}: {
  uri: string;
  alt?: string | null;
  /** What it is, when there's no alt text: "Photo", "Cover of …". */
  label: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ViewStyle>;
  contentFit?: ImageContentFit;
  autoplay?: boolean;
  /** Drawn over the image (inside the tap area). */
  children?: ReactNode;
  badge?: boolean;
  /** Passed through, so a long press still reaches the surrounding control (a message's menu). */
  onLongPress?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const name = imageLabel(alt, label);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        onLongPress={onLongPress}
        accessibilityRole="imagebutton"
        accessibilityLabel={name}
        accessibilityHint="Opens it full screen"
        style={style}
      >
        <Image
          source={{ uri }}
          style={[{ width: "100%", height: "100%" }, imageStyle as object]}
          contentFit={contentFit}
          autoplay={autoplay}
          accessibilityIgnoresInvertColors
          transition={160}
        />
        {children}
        {badge && alt?.trim() ? <AltBadge /> : null}
      </Pressable>
      {open ? <ImageViewer uri={uri} alt={alt} label={label} open={open} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
