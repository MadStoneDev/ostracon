import { router, useSegments } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconHome, IconMail, IconMessagePlus, IconPencil, IconUsers } from "@/components/icons";
import { useKeyboardOpen } from "@/components/Keyboard";
import { Avatar, Icon, PressScale, Txt, type TablerIcon } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { goToTab } from "@/lib/nav";
import { shellFor, type TabName } from "@/lib/shell";
import { tabPressedAgain } from "@/lib/tab-press";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION } from "@/theme/tokens";

/** The main button's size, and how far it rises above the bar (DESIGN.md Layout). */
const MAIN = 64;
const RISE = 26;

/**
 * The phone bottom nav (DESIGN.md Layout, Feed.dc.html): Home, Connect, the
 * main button, Messages, and your avatar (your profile). It sits under the
 * whole app's stack (src/app/(app)/_layout.tsx), so pushed screens keep it;
 * src/lib/shell.ts says which screens don't, and it's away while the
 * keyboard is open. On a pushed screen the tab underneath stays highlighted.
 */
export function BottomNav() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const unread = useUnread();
  const { current } = useAccounts();
  const shell = shellFor(useSegments() as string[]);
  const keyboard = useKeyboardOpen();
  const [under, setUnder] = useState<TabName>("index");
  if (shell.onTab && shell.tab && shell.tab !== under) setUnder(shell.tab);
  const active = shell.tab === undefined ? under : shell.tab;

  if (!shell.nav || keyboard) return null;

  const press = (name: TabName, href: Parameters<typeof goToTab>[0]) => {
    if (shell.onTab && shell.tab === name) return tabPressedAgain(name);
    haptics.selection();
    goToTab(href);
  };
  const item = (name: "index" | "connect" | "messages", href: "/" | "/connect" | "/messages", label: string, icon: TablerIcon) => {
    const focused = active === name;
    const count = name === "messages" ? unread.messages : 0;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={count ? `${label}, ${count} unread` : label}
        onPress={() => press(name, href)}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 60 }}
      >
        {/* Icons only (Feed.dc.html): the current one on a sand circle. */}
        <Circle on={focused}>
          <Icon icon={icon} size={22} tone={focused ? "ink" : "pencil"} />
          {count > 0 ? (
            // The unread count, as on the web (99+ past 99).
            <View
              style={{
                position: "absolute",
                top: 2,
                right: 2,
                minWidth: 18,
                height: 18,
                paddingHorizontal: 4,
                borderRadius: 9,
                backgroundColor: c.coral,
                borderWidth: 2,
                borderColor: c.sheet,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Txt variant="small" tone="onCoral" maxFontSizeMultiplier={1.2} style={{ fontFamily: FONTS.sansSemibold, fontSize: 10, lineHeight: 12 }}>
                {count > 99 ? "99+" : count}
              </Txt>
            </View>
          ) : null}
        </Circle>
      </Pressable>
    );
  };
  const main =
    active === "messages"
      ? { label: "New message", icon: IconMessagePlus, go: () => router.push("/messages/new") }
      : { label: "Write", icon: IconPencil, go: () => router.push("/write") };
  return (
    // A band of paper on top gives the main button room to break through
    // the bar: the whole button sits inside this view, so Android (which
    // ignores touches outside a view's bounds) takes taps on its top edge too.
    <View style={{ paddingTop: RISE, backgroundColor: c.paper }}>
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: c.sheet,
          borderTopWidth: 1,
          borderTopColor: c.rule,
          paddingBottom: insets.bottom,
          paddingHorizontal: 12,
        }}
      >
        {item("index", "/", "Home", IconHome)}
        {item("connect", "/connect", "Connect", IconUsers)}
        <View style={{ width: MAIN + 8 }} />
        {item("messages", "/messages", "Messages", IconMail)}
        {current ? (
          // Your own profile is a tab too (F.37).
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: active === "me" }}
            accessibilityLabel="Your profile"
            onPress={() => press("me", "/me")}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 60 }}
          >
            <Circle on={active === "me"}>
              <Avatar uri={current.avatarUrl} name={current.username} size={30} />
            </Circle>
          </Pressable>
        ) : (
          <View style={{ flex: 1 }} />
        )}
      </View>
      {/* The main button: its own element, not a tab, placed by this wrapper
          (the Pressable inside only scales in place). Write everywhere; New
          message in Messages. */}
      <View
        pointerEvents="box-none"
        style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", elevation: 6, zIndex: 2 }}
      >
        <PressScale
          scale={MOTION.pressReaction}
          accessibilityRole="button"
          accessibilityLabel={main.label}
          hitSlop={4}
          onPress={() => {
            haptics.light();
            main.go();
          }}
          style={{
            width: MAIN,
            height: MAIN,
            borderRadius: MAIN / 2,
            backgroundColor: c.coral,
            alignItems: "center",
            justifyContent: "center",
            // Ringed in the bar's colour where it breaks through the top.
            borderWidth: 4,
            borderColor: c.sheet,
            shadowColor: "#B4473A",
            shadowOpacity: 0.3,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 6 },
          }}
        >
          <Icon icon={main.icon} size={26} tone="onCoral" />
        </PressScale>
      </View>
    </View>
  );
}

/** The soft sand circle behind the current tab (DESIGN.md Layout › Bottom nav). */
function Circle({ on, children }: { on: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 48,
        height: 48,
        // Exactly half: a circle on every platform (a 999 radius drew a
        // rounded square on some Android builds; F.38).
        borderRadius: 24,
        backgroundColor: on ? c.sand : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </View>
  );
}
