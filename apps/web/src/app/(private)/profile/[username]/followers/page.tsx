import FollowListPage from "@/components/profile/follow-list-page";

type PageProps = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { username } = await params;
  return { title: `@${username} · Followers · Ostracon` };
}

export default async function FollowersPage({ params }: PageProps) {
  const { username } = await params;
  return <FollowListPage username={username} which="followers" />;
}
