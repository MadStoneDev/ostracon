import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { AccountSwitcher } from "./AccountSwitcher";
import { IconChevronLeft, IconSearch } from "./icons";
import { Avatar, IconButton, Logo, Txt } from "./ui";

/**
 * The phone TopBar: logo (or back + title), search, and your avatar, which
 * opens the account menu. The avatar is always there so you know who you are.
 */
export function TopBar({
  title,
  back,
  right,
  search = true,
  divider = true,
}: {
  title?: string;
  back?: boolean;
  right?: ReactNode;
  search?: boolean;
  /** False when tabs follow: their hairline is the only one (Feed.dc.html). */
  divider?: boolean;
}) {
  const c = useColors();
  const { current } = useAccounts();
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  const otherUnread = Object.values(unread.others).some((n) => n > 0);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 56,
        paddingHorizontal: SPACE.screen - 8,
        gap: 4,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: c.rule,
        backgroundColor: c.paper,
      }}
    >
      {back ? (
        <IconButton icon={IconChevronLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      ) : (
        <View style={{ paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Logo size={28} />
          {!title ? (
            <Txt variant="heading" style={{ fontSize: 21 }}>
              Ostracon
            </Txt>
          ) : null}
        </View>
      )}
      <View style={{ flex: 1 }}>
        {title ? (
          <Txt variant="uiStrong" numberOfLines={1} accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
            {title}
          </Txt>
        ) : null}
      </View>
      {right}
      {search ? <IconButton icon={IconSearch} label="Search" onPress={() => router.push("/search")} /> : null}
      {current ? (
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Account menu, signed in as @${current.username}`}
          hitSlop={6}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Avatar uri={current.avatarUrl} name={current.username} size={32} />
          {otherUnread ? (
            <View
              style={{
                position: "absolute",
                top: 6,
                right: 4,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: c.coral,
                borderWidth: 2,
                borderColor: c.paper,
              }}
            />
          ) : null}
        </Pressable>
      ) : null}
      <AccountSwitcher open={open} onClose={() => setOpen(false)} />
    </View>
  );
}
