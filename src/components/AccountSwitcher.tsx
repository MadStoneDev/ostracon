import { router } from "expo-router";
import { View } from "react-native";
import { accountLabel, canAddAccount, otherAccounts } from "@/lib/accounts";
import { haptics } from "@/lib/haptics";
import { useAccounts } from "@/state/accounts";
import { useUnread } from "@/state/unread";
import { SPACE } from "@/theme/tokens";
import { IconLifebuoy, IconLogout, IconSettings, IconUserPlus } from "./icons";
import { Avatar, Divider, Row, Sheet, Txt } from "./ui";

/**
 * The avatar menu: who you are, your other accounts (with their unread
 * counts), add an account, settings, "Need help now?" and sign out.
 */
export function AccountSwitcher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { current, list, switchTo, signOut } = useAccounts();
  const unread = useUnread();
  if (!current) return null;
  const others = otherAccounts(list);
  const go = (path: Parameters<typeof router.push>[0]) => {
    onClose();
    router.push(path);
  };
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: SPACE.screen, paddingVertical: 12 }}>
        <Avatar uri={current.avatarUrl} name={current.username} size={48} />
        <View style={{ flex: 1 }}>
          <Txt variant="uiStrong">{accountLabel(current)}</Txt>
          <Txt variant="meta">Signed in · posting as @{current.username}</Txt>
        </View>
      </View>
      <Row label="View profile" onPress={() => go(`/profile/${current.username}`)} />
      <Divider />
      {others.length ? (
        <>
          <Txt variant="label" style={{ paddingHorizontal: SPACE.screen, paddingTop: 12, paddingBottom: 4 }}>
            Switch account
          </Txt>
          {others.map((a) => {
            const count = unread.others[a.userId] ?? 0;
            return (
              <Row
                key={a.userId}
                label={accountLabel(a)}
                detail={count ? `${count} unread` : undefined}
                accessibilityHint="Switches to this account"
                right={<Avatar uri={a.avatarUrl} name={a.username} size={32} />}
                onPress={() => {
                  haptics.selection();
                  onClose();
                  switchTo(a.userId);
                }}
              />
            );
          })}
          <Divider />
        </>
      ) : null}
      {canAddAccount(list) ? <Row icon={IconUserPlus} label="Add an account" onPress={() => go("/add-account")} /> : null}
      <Row icon={IconSettings} label="Settings" onPress={() => go("/settings")} />
      <Row icon={IconLifebuoy} label="Need help now?" tone="coral" onPress={() => go("/help")} />
      <Divider />
      <Row
        icon={IconLogout}
        label={`Sign out of @${current.username}`}
        tone="danger"
        onPress={() => {
          onClose();
          signOut(current.userId);
        }}
      />
    </Sheet>
  );
}
