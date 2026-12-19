import { useLocalSearchParams } from "expo-router";
import { ProfileScreen } from "@/components/ProfileScreen";

/** Anyone's profile, pushed with Back. Your own is also a tab: (tabs)/me.tsx. */
export default function Profile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <ProfileScreen username={username} />;
}
