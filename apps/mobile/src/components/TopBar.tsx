import { router } from "expo-router";
import { type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { FONTS } from "@/theme/tokens";
import { goToTab } from "@/lib/nav";
import { useDrawer } from "./Drawer";
import { IconBell, IconChevronLeft, IconSearch } from "./icons";
import { IconButton, Logo, Txt } from "./ui";

/**
 * The top bar on every screen (DESIGN.md Layout, Feed.dc.html): the logo as
 * a button that opens the side drawer, the page heading (Feed, Connect,
 * Messages…), then search and Notifications with an unread dot. Screens
 * pushed on top (a post, a profile, settings) show Back and their title
 * instead of the logo, and only the buttons they ask for. On Notifications
 * and Search, their own button has the bottom nav's sand circle (`active`).
 * It never scrolls: screens put it, and any tabs right under it, above
 * their list.
 */
export function TopBar({
  title,
  back,
  right,
  search = true,
  notifications = !back,
  active,
  divider = true,
}: {
  title?: string;
  back?: boolean;
  right?: ReactNode;
  search?: boolean;
  /** The bell; off on pushed screens unless asked for. */
  notifications?: boolean;
  /** The screen this is, when it's one of the bar's own buttons (F.37). */
  active?: "search" | "notifications";
  /** False when tabs follow: their hairline is the only one (Feed.dc.html). */
  divider?: boolean;
}) {
  const c = useColors();
  const unread = useUnread();
  const drawer = useDrawer();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 56,
        paddingHorizontal: 8,
        gap: 6,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: c.rule,
        backgroundColor: c.paper,
      }}
    >
      {back ? (
        <IconButton icon={IconChevronLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      ) : (
        <Pressable
          onPress={drawer.open}
          accessibilityRole="button"
          accessibilityLabel="Open menu"
          hitSlop={4}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? c.sand : "transparent",
          })}
        >
          <Logo size={30} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        {title ? (
          back ? (
            <Txt variant="uiStrong" numberOfLines={1} accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
              {title}
            </Txt>
          ) : (
            <Txt
              variant="heading"
              numberOfLines={1}
              // Shrinks a little rather than cut a word on a 320px phone with
              // an extra button (Notifications' Mark all read, F.38).
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              accessibilityRole="header"
              style={{ fontFamily: FONTS.serifSemibold, fontSize: 22, lineHeight: 28 }}
            >
              {title}
            </Txt>
          )
        ) : null}
      </View>
      {right}
      {search ? (
        <IconButton
          icon={IconSearch}
          label="Search"
          selected={active === "search"}
          onPress={() => {
            if (active !== "search") router.push("/search");
          }}
        />
      ) : null}
      {notifications ? (
        <Pressable
          onPress={() => {
            if (active !== "notifications") goToTab("/notifications");
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: active === "notifications" }}
          accessibilityLabel={unread.notifications ? `Notifications, ${unread.notifications} new` : "Notifications"}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed || active === "notifications" ? c.sand : "transparent",
          })}
        >
          <IconBell size={22} color={c.ink} strokeWidth={1.5} />
          {unread.notifications > 0 ? (
            <View
              style={{
                position: "absolute",
                top: 10,
                right: 11,
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: c.coral,
                borderWidth: 2,
                borderColor: active === "notifications" ? c.sand : c.paper,
              }}
            />
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}
