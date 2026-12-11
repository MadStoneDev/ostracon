import { router } from "expo-router";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEdgeSwipe } from "@/components/Drawer";
import { IconHome, IconMail, IconMessagePlus, IconPencil, IconUsers } from "@/components/icons";
import { Avatar, Icon, PressScale, Txt, type TablerIcon } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII } from "@/theme/tokens";

/** The tabs in the bottom nav. Notifications is a tab screen too, but opens from the TopBar's bell. */
const TABS: Record<string, { label: string; icon: TablerIcon }> = {
  index: { label: "Home", icon: IconHome },
  connect: { label: "Connect", icon: IconUsers },
  messages: { label: "Messages", icon: IconMail },
};

/**
 * The phone bottom nav (DESIGN.md Layout, Feed.dc.html): Home, Connect, the
 * main button, Messages, and your avatar (your profile). Notifications live
 * in the TopBar. A swipe in from the left edge opens the side drawer.
 */
export default function TabsLayout() {
  const edgeSwipe = useEdgeSwipe();
  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="connect" />
        <Tabs.Screen name="messages" />
        <Tabs.Screen name="notifications" />
      </Tabs>
    </View>
  );
}

/** The main button's size, and how far it rises above the bar (DESIGN.md Layout). */
const MAIN = 64;
const RISE = 26;

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const unread = useUnread();
  const { current } = useAccounts();
  const routes = state.routes;
  const inMessages = routes[state.index]?.name === "messages";
  const item = (name: string) => {
    const i = routes.findIndex((r) => r.name === name);
    const route = routes[i];
    const meta = TABS[name];
    if (!route || !meta) return null;
    const focused = state.index === i;
    const count = name === "messages" ? unread.messages : 0;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={count ? `${meta.label}, ${count} unread` : meta.label}
        onPress={() => {
          if (!focused) haptics.selection();
          navigateToTab(route.key);
        }}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 60 }}
      >
        {/* Icons only (Feed.dc.html): the current one on a sand circle. */}
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: RADII.pill,
            backgroundColor: focused ? c.sand : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon icon={meta.icon} size={22} tone={focused ? "ink" : "pencil"} />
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
        </View>
      </Pressable>
    );
  };
  const main = inMessages
    ? { label: "New message", icon: IconMessagePlus, go: () => router.push("/messages/new") }
    : {
        label: "Write",
        icon: IconPencil,
        go: () => router.push("/write"),
      };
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
        {item("index")}
        {item("connect")}
        <View style={{ width: MAIN + 8 }} />
        {item("messages")}
        {current ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Your profile"
            onPress={() => {
              haptics.selection();
              router.push(`/profile/${current.username}`);
            }}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 60 }}
          >
            <View style={{ borderRadius: RADII.pill, borderWidth: 2, borderColor: c.sheet }}>
              <Avatar uri={current.avatarUrl} name={current.username} size={30} />
            </View>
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
