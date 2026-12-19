import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Keyboard,
  LayoutAnimation,
  Platform,
  ScrollView,
  TextInput,
  View,
  type HostInstance,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { keyboardOverlap, revealOffset } from "@/lib/keyboard";

/**
 * No field, button or reply box under the keyboard, anywhere in the app
 * (F.21). React Native's KeyboardAvoidingView does nothing on Android with
 * edge-to-edge (the window no longer resizes), so this measures instead:
 * a view's bottom against the keyboard's top, both in window coordinates,
 * and pads the view by the difference. Where the window does resize the
 * difference is 0, so nothing is added twice.
 *
 * - <KeyboardAvoid>: a flex:1 box whose content (a list and a reply box, a
 *   chat) ends at the top of the keyboard.
 * - <KeyboardScroll>: a ScrollView in one, which also scrolls the focused
 *   field into view, again when focus moves to another field or the field
 *   grows while you type.
 */

const IOS = Platform.OS === "ios";

/** The keyboard's top in window coordinates, or null when it's closed. */
function useKeyboardTop(onChange?: (e: KeyboardEvent | null) => void): number | null {
  const [top, setTop] = useState<number | null>(null);
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  });
  useEffect(() => {
    const show = (e: KeyboardEvent) => {
      // iOS sends a frame change when it closes, too: its top is then the screen's bottom.
      setTop(e.endCoordinates.height > 0 ? e.endCoordinates.screenY : null);
      changed.current?.(e);
    };
    const hide = (e: KeyboardEvent | null) => {
      setTop(null);
      changed.current?.(e);
    };
    const subs = IOS
      ? [Keyboard.addListener("keyboardWillChangeFrame", show), Keyboard.addListener("keyboardWillHide", hide)]
      : [Keyboard.addListener("keyboardDidShow", show), Keyboard.addListener("keyboardDidHide", () => hide(null))];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return top;
}

/** Whether the keyboard is up (the bottom nav is away while it is, F.37). */
export function useKeyboardOpen(): boolean {
  return useKeyboardTop() !== null;
}

/** Matches the keyboard's own movement on iOS (Android has no timing to follow). */
function animateWith(e: KeyboardEvent | null) {
  if (!IOS || !e || !e.duration) return;
  LayoutAnimation.configureNext({
    duration: Math.max(e.duration, 10),
    update: { duration: Math.max(e.duration, 10), type: LayoutAnimation.Types.keyboard },
  });
}

/**
 * Bottom padding that keeps `ref`'s content above the keyboard, and the
 * view's onLayout: the bottom nav leaves as the keyboard opens, so the view
 * grows after it was measured and is measured again.
 */
function useKeyboardPadding(ref: RefObject<HostInstance | null>): { pad: number; onLayout: () => void } {
  const [pad, setPad] = useState(0);
  const keyboardTop = useKeyboardTop((e) => {
    const top = e && e.endCoordinates.height > 0 ? e.endCoordinates.screenY : null;
    if (top === null) {
      animateWith(e);
      setPad(0);
      return;
    }
    ref.current?.measureInWindow((_x, y, _w, h) => {
      animateWith(e);
      setPad(keyboardOverlap(y + h, top));
    });
  });
  const onLayout = () => {
    if (keyboardTop === null) return;
    ref.current?.measureInWindow((_x, y, _w, h) => setPad(keyboardOverlap(y + h, keyboardTop)));
  };
  return { pad: keyboardTop === null ? 0 : pad, onLayout };
}

export function KeyboardAvoid({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<HostInstance>(null);
  const { pad, onLayout } = useKeyboardPadding(ref);
  return (
    <View ref={ref} onLayout={onLayout} style={[{ flex: 1 }, style, { paddingBottom: pad }]}>
      {children}
    </View>
  );
}

export function KeyboardScroll({
  children,
  style,
  containerStyle,
  scrollRef,
  onScroll,
  onContentSizeChange,
  footer,
  ...props
}: ScrollViewProps & {
  style?: StyleProp<ViewStyle>;
  /** The box around the ScrollView: flex:1 unless given (a sheet's content only shrinks). */
  containerStyle?: StyleProp<ViewStyle>;
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** Pinned under the ScrollView, so it sits on top of the keyboard (Write's formatting bar). */
  footer?: ReactNode;
}) {
  const outer = useRef<HostInstance>(null);
  const own = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? own;
  const offset = useRef(0);
  const contentHeight = useRef(0);
  const { pad, onLayout } = useKeyboardPadding(outer);
  const open = pad > 0 || keyboardIsVisible();

  // The focused field into the visible area (scroll is a ref: read when called).
  const reveal = () => revealIn(scroll, offset.current);

  // After the padding settles, and whenever focus moves to another field while the keyboard is up.
  useEffect(() => {
    if (!open) return;
    const first = setTimeout(() => revealIn(scroll, offset.current), IOS ? 280 : 80);
    let focused: unknown = TextInput.State.currentlyFocusedInput();
    const watch = setInterval(() => {
      const now = TextInput.State.currentlyFocusedInput();
      if (now && now !== focused) revealIn(scroll, offset.current);
      focused = now;
    }, 250);
    return () => {
      clearTimeout(first);
      clearInterval(watch);
    };
  }, [open, pad, scroll]);

  return (
    <View ref={outer} onLayout={onLayout} style={[containerStyle ?? { flex: 1 }, { paddingBottom: pad }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        {...props}
        style={style}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          offset.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
        onContentSizeChange={(w, h) => {
          // Typing grew a field: keep its end (where the caret usually is) in view.
          const grew = h - contentHeight.current;
          contentHeight.current = h;
          if (open && grew > 0 && grew < 200) reveal();
          onContentSizeChange?.(w, h);
        }}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/** Scroll `scroll` so the focused field shows (src/lib/keyboard.ts). */
function revealIn(scroll: RefObject<ScrollViewInstance | null>, offset: number) {
  const field = TextInput.State.currentlyFocusedInput();
  const view = scroll.current;
  if (!field || !view) return;
  view.measureInWindow((_vx, vy, _vw, vh) => {
    field.measureInWindow((_fx, fy, _fw, fh) => {
      const next = revealOffset({ fieldTop: fy, fieldBottom: fy + fh, viewTop: vy, viewBottom: vy + vh, offset });
      if (next !== null) scroll.current?.scrollTo({ y: next, animated: true });
    });
  });
}

function keyboardIsVisible(): boolean {
  return typeof Keyboard.isVisible === "function" ? Keyboard.isVisible() : false;
}
