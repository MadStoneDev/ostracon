import { Tabs } from "expo-router/js-tabs";
import { View } from "react-native";
import { useEdgeSwipe } from "@/components/Drawer";

/**
 * The tab screens: Home, Connect, Messages, your profile, and Notifications
 * (opened from the TopBar's bell). The bar itself is the app's BottomNav,
 * under the stack in ../_layout.tsx, so pushed screens keep it (F.37). A
 * swipe in from the left edge opens the side drawer.
 */
export default function TabsLayout() {
  const edgeSwipe = useEdgeSwipe();
  return (
    <View style={{ flex: 1 }} {...edgeSwipe}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={() => null}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="connect" />
        <Tabs.Screen name="messages" />
        <Tabs.Screen name="me" />
        <Tabs.Screen name="notifications" />
      </Tabs>
    </View>
  );
}
