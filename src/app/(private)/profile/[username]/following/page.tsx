import FollowListPage from "@/components/profile/follow-list-page";

type PageProps = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { username } = await params;
  return { title: `@${username} · Following · Ostracon` };
}

export default async function FollowingPage({ params }: PageProps) {
  const { username } = await params;
  return <FollowListPage username={username} which="following" />;
}
