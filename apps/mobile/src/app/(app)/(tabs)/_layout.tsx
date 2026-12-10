import { router } from "expo-router";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconBell, IconHome, IconMessage, IconMessagePlus, IconPencil, IconUsersGroup } from "@/components/icons";
import { Icon, PressScale, type TablerIcon } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { MOTION, RADII } from "@/theme/tokens";

const TABS: Record<string, { label: string; icon: TablerIcon }> = {
  index: { label: "Home", icon: IconHome },
  connect: { label: "Communities", icon: IconUsersGroup },
  notifications: { label: "Notifications", icon: IconBell },
  messages: { label: "Messages", icon: IconMessage },
};

/**
 * The phone bottom nav (DESIGN.md Layout): Home, Communities,
 * Notifications and Messages as icons, and the main button: a 64px coral
 * circle breaking through the top of the bar, ringed in the bar's colour.
 * It opens Write, and starts a new message while you're in Messages.
 */
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="connect" />
      <Tabs.Screen name="notifications" />
      <Tabs.Screen name="messages" />
    </Tabs>
  );
}

/** The main button's size, and how far it rises above the bar (DESIGN.md Layout). */
const MAIN = 64;
const RISE = 24;

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const unread = useUnread();
  const { current } = useAccounts();
  const routes = state.routes;
  const inMessages = routes[state.index]?.name === "messages";
  const item = (i: number) => {
    const route = routes[i];
    const meta = TABS[route.name];
    if (!meta) return null;
    const focused = state.index === i;
    const count = route.name === "notifications" ? unread.notifications : route.name === "messages" ? unread.messages : 0;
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
            <View
              style={{
                position: "absolute",
                top: 6,
                right: 7,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: c.coral,
                borderWidth: 2,
                borderColor: c.sheet,
              }}
            />
          ) : null}
        </View>
      </Pressable>
    );
  };
  const main = inMessages
    ? { label: "New message", icon: IconMessagePlus, go: () => router.push("/messages/new") }
    : {
        label: current?.username ? `Write, posting as @${current.username}` : "Write",
        icon: IconPencil,
        go: () => router.push("/write"),
      };
  return (
    // A band of paper on top gives the main button room to break through
    // the bar and still take touches on Android (which ignores touches
    // outside a view's bounds).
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
        {item(0)}
        {item(1)}
        <View style={{ width: MAIN + 8 }} />
        {item(2)}
        {item(3)}
      </View>
      {/* The main button: its own element, not a tab. Write everywhere; New message in Messages. */}
      <PressScale
        scale={MOTION.pressReaction}
        accessibilityRole="button"
        accessibilityLabel={main.label}
        onPress={() => {
          haptics.light();
          main.go();
        }}
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          marginLeft: -MAIN / 2,
          width: MAIN,
          height: MAIN,
          borderRadius: MAIN / 2,
          backgroundColor: c.coral,
          alignItems: "center",
          justifyContent: "center",
          // Ringed in the bar's colour where it breaks through the top.
          borderWidth: 5,
          borderColor: c.sheet,
          shadowColor: "#B4473A",
          shadowOpacity: 0.3,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 6 },
          elevation: 4,
        }}
      >
        <Icon icon={main.icon} size={26} tone="onCoral" />
      </PressScale>
    </View>
  );
}
