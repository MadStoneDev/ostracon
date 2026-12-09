import { redirect } from "next/navigation";

/** Trending became the Discover tab of the home feed. */
export default function TrendingPage() {
  redirect("/explore?tab=discover");
}
