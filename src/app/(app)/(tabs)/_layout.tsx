import { router } from "expo-router";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconBell, IconHome, IconMessage, IconPencil, IconUsersGroup } from "@/components/icons";
import { Icon, PressScale, Txt, type TablerIcon } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS, MOTION, RADII } from "@/theme/tokens";

const TABS: Record<string, { label: string; icon: TablerIcon }> = {
  index: { label: "Home", icon: IconHome },
  connect: { label: "Communities", icon: IconUsersGroup },
  notifications: { label: "Notifications", icon: IconBell },
  messages: { label: "Messages", icon: IconMessage },
};

/**
 * The phone bottom nav (DESIGN.md Layout): Home, Communities, Write (a raised
 * coral circle), Notifications and Messages.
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

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const unread = useUnread();
  const { current } = useAccounts();
  const routes = state.routes;
  const item = (i: number) => {
    const route = routes[i];
    const meta = TABS[route.name];
    if (!meta) return null;
    const focused = state.index === i;
    const badge =
      (route.name === "notifications" && unread.notifications > 0) || (route.name === "messages" && unread.messages > 0);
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
        style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 56 }}
      >
        <View
          style={{
            paddingHorizontal: 16,
            height: 32,
            borderRadius: RADII.pill,
            backgroundColor: focused ? c.sand : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon icon={meta.icon} size={23} tone={focused ? "ink" : "pencil"} />
          {badge ? (
            <View
              style={{
                position: "absolute",
                top: 3,
                right: 10,
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: c.coral,
                borderWidth: 1.5,
                borderColor: c.sheet,
              }}
            />
          ) : null}
        </View>
        <Txt variant="small" tone={focused ? "ink" : "pencil"} style={{ fontSize: 11, fontFamily: focused ? FONTS.sansSemibold : FONTS.sans }}>
          {meta.label}
        </Txt>
      </Pressable>
    );
  };
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: c.sheet,
        borderTopWidth: 1,
        borderTopColor: c.rule,
        paddingBottom: insets.bottom,
        paddingHorizontal: 4,
      }}
    >
      {item(0)}
      {item(1)}
      <View style={{ flex: 1, alignItems: "center" }}>
        <PressScale
          scale={MOTION.pressReaction}
          accessibilityRole="button"
          accessibilityLabel={current?.username ? `Write, posting as @${current.username}` : "Write"}
          onPress={() => {
            haptics.light();
            router.push("/write");
          }}
          style={{
            width: 54,
            height: 54,
            borderRadius: 27,
            backgroundColor: c.coral,
            alignItems: "center",
            justifyContent: "center",
            marginTop: -18,
            borderWidth: 4,
            borderColor: c.paper,
            shadowColor: "#1F1D1B",
            shadowOpacity: 0.22,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 6 },
            elevation: 3,
          }}
        >
          <Icon icon={IconPencil} size={24} tone="onCoral" />
        </PressScale>
      </View>
      {item(2)}
      {item(3)}
    </View>
  );
}
