import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII } from "@/theme/tokens";

/** A short message at the bottom of the screen ("Saved", "Reported"). */
const Ctx = createContext<(message: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (text: string) => {
      setMessage(text);
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: MOTION.base, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: MOTION.base, useNativeDriver: true }).start(() => setMessage(null));
      }, 2600);
    },
    [opacity],
  );

  return (
    <Ctx.Provider value={show}>
      {children}
      {message ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 84, alignItems: "center" }}>
          <Animated.Text
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={{
              opacity,
              backgroundColor: c.ink,
              color: c.paper,
              fontFamily: FONTS.sansMedium,
              fontSize: 14,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: RADII.pill,
              overflow: "hidden",
              maxWidth: "88%",
              textAlign: "center",
            }}
          >
            {message}
          </Animated.Text>
        </View>
      ) : null}
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
