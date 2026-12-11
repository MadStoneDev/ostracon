import { router } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type GestureResponderHandlers,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_VERSION } from "@/config";
import { MAX_ACCOUNTS, accountLabel, canAddAccount, otherAccounts } from "@/lib/accounts";
import { ACCOUNTS } from "@ostracon/shared/account-copy";
import { haptics } from "@/lib/haptics";
import { openWebsite } from "@/lib/open";
import { hasPin } from "@/lib/pin-store";
import { closesLeftOnRelease, isEdgeSwipeOpen, isSwipeLeft, opensOnRelease } from "@/lib/swipe";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors, useTheme } from "@/theme/theme";
import { FONTS, MOTION, RADII } from "@/theme/tokens";
import { IconLock, IconPlus } from "./icons";
import { Avatar, Icon, Txt } from "./ui";

/** The drawer's width (Drawer.dc.html), never wider than most of the screen. */
const WIDTH = 304;

type DrawerState = { open: () => void; close: () => void; isOpen: boolean };
const Ctx = createContext<DrawerState>({ open: () => {}, close: () => {}, isOpen: false });

/** Opens the side drawer (the TopBar's logo). */
export function useDrawer(): DrawerState {
  return useContext(Ctx);
}

/**
 * The side drawer (DESIGN.md Layout, Drawer.dc.html), for every screen
 * inside the app: the logo in the TopBar opens it, and so does a swipe in
 * from the left edge on the tab screens (`useEdgeSwipe`). It closes with a
 * tap outside, Android's back button and a swipe left.
 */
export function DrawerProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <SideDrawer open={isOpen} onClose={close} />
    </Ctx.Provider>
  );
}

/**
 * Spread on a tab screen's container: a sideways swipe that starts at the
 * left edge opens the drawer. It only claims the touch once the drag is
 * clearly sideways from the edge, so taps and scrolls stay the screen's.
 */
export function useEdgeSwipe(): GestureResponderHandlers {
  const { open } = useDrawer();
  return useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (e, g) => isEdgeSwipeOpen(g.x0, g.dx, g.dy),
        onPanResponderRelease: (_, g) => {
          if (opensOnRelease(g.dx, g.vx)) open();
        },
        onPanResponderTerminationRequest: () => false,
      }).panHandlers,
    [open],
  );
}

function SideDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(WIDTH, Math.round(screenWidth * 0.84));
  // 0 closed, 1 open; the drag follows the finger on top of it.
  const [progress] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(false);
  const closing = useRef(false);

  useEffect(() => {
    if (open) {
      closing.current = false;
      setShown(true);
      drag.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: MOTION.slow,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    } else if (shown && !closing.current) {
      closing.current = true;
      Animated.timing(progress, {
        toValue: 0,
        duration: MOTION.base,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        setShown(false);
        drag.setValue(0);
      });
    }
  }, [open, shown, progress, drag]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => isSwipeLeft(g.dx, g.dy),
        onMoveShouldSetPanResponderCapture: (_, g) => isSwipeLeft(g.dx, g.dy),
        onPanResponderMove: (_, g) => drag.setValue(Math.min(0, g.dx)),
        onPanResponderRelease: (_, g) => {
          if (closesLeftOnRelease(g.dx, g.vx)) onClose();
          else Animated.timing(drag, { toValue: 0, duration: MOTION.fast, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () =>
          Animated.timing(drag, { toValue: 0, duration: MOTION.fast, useNativeDriver: true }).start(),
      }).panHandlers,
    [drag, onClose],
  );

  const translateX = reduceMotion
    ? drag
    : Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }), drag);
  const panelOpacity = reduceMotion ? progress : 1;

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1 }}>
        <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: progress }}>
          <Pressable
            style={{ flex: 1, backgroundColor: c.scrim }}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
          />
        </Animated.View>
        <Animated.View
          {...swipe}
          accessibilityViewIsModal
          accessibilityLabel="Menu"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width,
            backgroundColor: c.sheet,
            borderTopRightRadius: 22,
            borderBottomRightRadius: 22,
            opacity: panelOpacity,
            transform: [{ translateX }],
            shadowColor: "#1F1D1B",
            shadowOpacity: 0.25,
            shadowRadius: 20,
            shadowOffset: { width: 12, height: 0 },
            elevation: 12,
          }}
        >
          <DrawerContent onClose={onClose} topInset={insets.top} bottomInset={insets.bottom} />
        </Animated.View>
      </View>
    </Modal>
  );
}

function DrawerContent({ onClose, topInset, bottomInset }: { onClose: () => void; topInset: number; bottomInset: number }) {
  const c = useColors();
  const { scheme, setAppearance } = useTheme();
  const { current, list, profile, switchTo, signOut, lockNow } = useAccounts();
  const unread = useUnread();
  const [pinSet, setPinSet] = useState(false);
  const userId = current?.userId;
  useEffect(() => {
    if (!userId) return;
    let live = true;
    hasPin(userId).then((v) => live && setPinSet(v)).catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);
  if (!current) return null;

  const others = otherAccounts(list);
  const staff = !!(profile?.is_admin || profile?.is_moderator);
  const night = scheme === "night";
  const go = (path: Parameters<typeof router.push>[0]) => {
    onClose();
    router.push(path);
  };

  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, paddingTop: topInset + 18, paddingBottom: bottomInset + 18, paddingHorizontal: 12 }}
      bounces={false}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 12 }}>
        <Avatar uri={current.avatarUrl} name={current.username} size={52} />
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong" numberOfLines={1} style={{ fontFamily: FONTS.sansSemibold, fontSize: 16 }}>
            {accountLabel(current)}
          </Txt>
          <Txt variant="meta" tone="pencil" numberOfLines={1}>
            @{current.username}
          </Txt>
        </View>
      </View>

      {others.map((a) => {
        const count = unread.others[a.userId] ?? 0;
        return (
          <Pressable
            key={a.userId}
            accessibilityRole="button"
            accessibilityLabel={`Switch to @${a.username}${count ? `, ${count} unread` : ""}`}
            onPress={() => {
              haptics.selection();
              onClose();
              switchTo(a.userId);
            }}
            style={({ pressed }) => [rowStyle(52), pressed && { backgroundColor: c.sand }]}
          >
            <Avatar uri={a.avatarUrl} name={a.username} size={34} />
            <Txt variant="ui" numberOfLines={1} style={{ flex: 1 }}>
              @{a.username}
            </Txt>
            {count > 0 ? (
              <View
                style={{
                  minWidth: 22,
                  height: 22,
                  paddingHorizontal: 7,
                  borderRadius: RADII.pill,
                  backgroundColor: c.coral,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Txt variant="small" tone="onCoral" style={{ fontFamily: FONTS.sansSemibold, fontSize: 12 }}>
                  {count > 99 ? "99+" : count}
                </Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
      {canAddAccount(list) ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => go("/add-account")}
          style={({ pressed }) => [rowStyle(52), pressed && { backgroundColor: c.sand }]}
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: c.ruleStrong,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon icon={IconPlus} size={18} tone="pencil" />
          </View>
          <Txt variant="ui">{ACCOUNTS.add}</Txt>
        </Pressable>
      ) : (
        <Txt variant="small" tone="pencil" style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
          {ACCOUNTS.full(MAX_ACCOUNTS, "phone")}
        </Txt>
      )}

      <View style={{ height: 1, backgroundColor: c.rule, marginVertical: 8, marginHorizontal: 8 }} />

      <DrawerLink label="Your profile" onPress={() => go(`/profile/${current.username}`)} />
      {/* No Ostracon+ here: the app doesn't name or sell it (docs/mobile/STORE.md › Selling Ostracon+). */}
      <DrawerLink label="Settings" onPress={() => go("/settings")} />
      <DrawerLink
        label="Help"
        accessibilityHint="Opens the website"
        onPress={() => {
          onClose();
          openWebsite("/support");
        }}
      />
      {pinSet ? (
        <DrawerLink
          label="Lock Ostracon"
          icon
          onPress={() => {
            onClose();
            lockNow();
          }}
        />
      ) : null}
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: night }}
        accessibilityLabel="Night"
        onPress={() => {
          haptics.selection();
          setAppearance(night ? "day" : "night");
        }}
        style={({ pressed }) => [rowStyle(48), { justifyContent: "space-between" }, pressed && { backgroundColor: c.sand }]}
      >
        <Txt variant="ui">Night</Txt>
        <View
          style={{
            width: 44,
            height: 26,
            borderRadius: RADII.pill,
            padding: 3,
            backgroundColor: night ? c.coral : c.rule,
            alignItems: night ? "flex-end" : "flex-start",
          }}
        >
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.sheet }} />
        </View>
      </Pressable>
      {staff ? (
        <DrawerLink
          label="Admin"
          tone="pencil"
          accessibilityHint="Opens the website"
          onPress={() => {
            onClose();
            openWebsite("/admin");
          }}
        />
      ) : null}

      <View style={{ flex: 1, minHeight: 16 }} />

      <DrawerLink label="Need help now?" tone="coral" strong onPress={() => go("/help")} />
      <DrawerLink
        label={`Sign out of @${current.username}`}
        onPress={() => {
          onClose();
          signOut(current.userId);
        }}
      />
      <Txt variant="small" tone="pencil" style={{ paddingHorizontal: 8, paddingTop: 10 }}>
        Ostracon {APP_VERSION}
      </Txt>
    </ScrollView>
  );
}

function rowStyle(minHeight: number) {
  return {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    minHeight,
    paddingHorizontal: 8,
    borderRadius: 12,
  };
}

function DrawerLink({
  label,
  onPress,
  tone = "ink",
  strong,
  icon,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  tone?: "ink" | "pencil" | "coral";
  strong?: boolean;
  icon?: boolean;
  accessibilityHint?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [rowStyle(48), pressed && { backgroundColor: c.sand }]}
    >
      {icon ? <Icon icon={IconLock} size={20} tone="ink" /> : null}
      <Txt variant={strong ? "uiStrong" : "ui"} tone={tone}>
        {label}
      </Txt>
    </Pressable>
  );
}
