import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";

/**
 * Revalidate feed paths for posts whose scheduled publish time has just passed.
 * Feed queries already filter on published_at <= now(), so posts become visible
 * automatically — this just warms caches and triggers ISR-style updates.
 *
 * Recommended schedule (vercel.json): every 5 minutes
 *   { "path": "/api/cron/publish-scheduled", "schedule": "*\/5 * * * *" }
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - 10 * 60 * 1000).toISOString();

  const { data: posts, error } = await supabase
    .from("fragments")
    .select("id, user_id, community_id")
    .eq("is_draft", false)
    .gte("published_at", windowStart)
    .lte("published_at", now.toISOString());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const count = posts?.length ?? 0;
  if (count === 0) {
    return NextResponse.json({ published: 0 });
  }

  revalidatePath("/explore");
  revalidatePath("/explore/trending");

  const communityIds = new Set(posts!.map((p) => p.community_id).filter(Boolean));
  for (const cid of communityIds) {
    revalidatePath(`/connect/${cid}`);
  }

  return NextResponse.json({ published: count });
}
