import { useMemo, useState } from "react";
import { Animated, PanResponder, type GestureResponderHandlers } from "react-native";
import { closesOnRelease, isSwipeDown } from "@/lib/swipe";

/**
 * Swipe down to close: spread `panHandlers` on a sheet's or modal's top
 * (handle, title, close button) and, to follow the finger, `translateY` on
 * what moves. Built on PanResponder, so it needs no native module.
 */
export function useSwipeDown(
  onClose: () => void,
  enabled = true,
): { panHandlers: GestureResponderHandlers; translateY: Animated.Value } {
  const [translateY] = useState(() => new Animated.Value(0));
  const panHandlers = useMemo(() => {
    const settle = () => Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => enabled && isSwipeDown(g.dx, g.dy),
      onMoveShouldSetPanResponderCapture: (_, g) => enabled && isSwipeDown(g.dx, g.dy),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (closesOnRelease(g.dy, g.vy)) {
          onClose();
          translateY.setValue(0);
        } else settle();
      },
      onPanResponderTerminate: settle,
    }).panHandlers;
  }, [enabled, onClose, translateY]);
  return { panHandlers, translateY };
}
