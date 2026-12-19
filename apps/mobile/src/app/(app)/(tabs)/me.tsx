import { ProfileScreen } from "@/components/ProfileScreen";
import { useSession } from "@/state/accounts";

/** Your own profile as a tab, from the avatar in the bottom nav (F.37): no Back, and tapping the avatar again scrolls up. */
export default function Me() {
  const { account } = useSession();
  return <ProfileScreen username={account.username ?? ""} asTab />;
}
