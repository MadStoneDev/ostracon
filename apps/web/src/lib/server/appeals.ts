import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { failure, type WriteFailure } from "@/lib/server/write-auth";
import {
  APPEAL_TEXT,
  appealReasonProblem,
  decisionContext,
  decisionLabel,
  sortDecisions,
  type AppealDecision,
  type AppealDetail,
  type AppealType,
} from "@ostracon/shared/appeals";

/**
 * Appeals (F.28): the decisions you can appeal, one decision, and sending
 * an appeal. The website's /appeal pages and form and the app's Appeals
 * screens (GET /api/appeals, GET and POST /api/appeals/:type/:id) run this.
 * Open to suspended and banned accounts: that's who needs it. A post's
 * decision can be appealed by its author, including the real author of an
 * anonymous post (fragment_authors); an account's by the person reported.
 * Once each, 20 to 1,000 characters (packages/shared/src/appeals.ts; the
 * database holds the same since migration 027, and only the server writes
 * appeals). Server only.
 */

export type AppealCaller = { userId: string; supabase: SupabaseClient };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Your posts, including the anonymous ones you wrote. */
async function yourPostIds(userId: string, postIds: string[]): Promise<Set<string>> {
  if (postIds.length === 0) return new Set();
  const admin = createAdminClient();
  const [own, anon] = await Promise.all([
    admin.from("fragments").select("id").in("id", postIds).eq("user_id", userId),
    admin.from("fragment_authors").select("fragment_id").in("fragment_id", postIds).eq("user_id", userId),
  ]);
  return new Set([
    ...((own.data ?? []) as { id: string }[]).map((r) => r.id),
    ...((anon.data ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id),
  ]);
}

type FlagResolution = {
  id: string;
  fragment_id: string;
  status: string | null;
  resolution: string | null;
  action_taken: string | null;
  resolved_at: string | null;
};

async function postTitles(ids: string[]): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const { data } = await createAdminClient().from("fragments").select("id, title").in("id", ids);
  return new Map(((data ?? []) as { id: string; title: string | null }[]).map((r) => [r.id, r.title]));
}

/** Decisions about your account and posts that are open to appeal or appealed. */
export async function listAppealableDecisions(ctx: AppealCaller): Promise<AppealDecision[]> {
  const admin = createAdminClient();
  const [authored, anon, reports] = await Promise.all([
    admin.from("fragments").select("id").eq("user_id", ctx.userId).limit(5000),
    admin.from("fragment_authors").select("fragment_id").eq("user_id", ctx.userId).limit(5000),
    admin
      .from("user_report_resolutions")
      .select("id, status, resolution, action_taken, resolved_at")
      .eq("reported_user_id", ctx.userId)
      .in("status", ["resolved", "appealed"])
      .order("resolved_at", { ascending: false })
      .limit(50),
  ]);
  const postIds = [
    ...((authored.data ?? []) as { id: string }[]).map((r) => r.id),
    ...((anon.data ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id),
  ];
  let flags: FlagResolution[] = [];
  if (postIds.length > 0) {
    const { data } = await admin
      .from("fragment_flag_resolutions")
      .select("id, fragment_id, status, resolution, action_taken, resolved_at")
      .in("fragment_id", postIds)
      .in("status", ["resolved", "appealed"])
      .order("resolved_at", { ascending: false })
      .limit(50);
    flags = (data ?? []) as FlagResolution[];
  }
  const titles = await postTitles([...new Set(flags.map((f) => f.fragment_id))]);
  type ReportResolution = { id: string; status: string | null; resolution: string | null; action_taken: string | null; resolved_at: string | null };
  const status = (s: string | null): AppealDecision["status"] => (s === "appealed" ? "appealed" : "resolved");
  return sortDecisions([
    ...((reports.data ?? []) as ReportResolution[]).map((r) => ({
      type: "report" as const,
      id: r.id,
      label: decisionLabel("report"),
      detail: r.resolution || r.action_taken || "Report resolved",
      status: status(r.status),
      resolvedAt: r.resolved_at,
    })),
    ...flags.map((r) => ({
      type: "flag" as const,
      id: r.id,
      label: decisionLabel("flag", titles.get(r.fragment_id)),
      detail: r.resolution || r.action_taken || "Flag resolved",
      status: status(r.status),
      resolvedAt: r.resolved_at,
    })),
  ]);
}

/** One of your decisions, with your appeal if you sent one; null if it isn't yours. */
export async function appealDetail(ctx: AppealCaller, type: AppealType, resolutionId: unknown): Promise<AppealDetail | null> {
  if (typeof resolutionId !== "string" || !UUID_RE.test(resolutionId)) return null;
  const admin = createAdminClient();
  let detail: Omit<AppealDetail, "appeal">;
  if (type === "flag") {
    const { data } = await admin
      .from("fragment_flag_resolutions")
      .select("id, fragment_id, resolution, action_taken, resolved_at")
      .eq("id", resolutionId)
      .maybeSingle();
    const r = data as (FlagResolution & { fragment_id: string }) | null;
    if (!r || !(await yourPostIds(ctx.userId, [r.fragment_id])).has(r.fragment_id)) return null;
    const title = (await postTitles([r.fragment_id])).get(r.fragment_id);
    detail = {
      type,
      id: r.id,
      context: decisionContext("flag", title),
      decision: r.resolution || r.action_taken || "Flag resolved",
      resolvedAt: r.resolved_at,
    };
  } else {
    const { data } = await admin
      .from("user_report_resolutions")
      .select("id, reported_user_id, resolution, action_taken, resolved_at")
      .eq("id", resolutionId)
      .maybeSingle();
    const r = data as { id: string; reported_user_id: string; resolution: string | null; action_taken: string | null; resolved_at: string | null } | null;
    if (!r || r.reported_user_id !== ctx.userId) return null;
    detail = {
      type,
      id: r.id,
      context: decisionContext("report"),
      decision: r.resolution || r.action_taken || "Report resolved",
      resolvedAt: r.resolved_at,
    };
  }
  const { data: appeal } = await admin
    .from(type === "flag" ? "flag_appeals" : "report_appeals")
    .select("status, created_at")
    .eq("resolution_id", resolutionId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const a = appeal as { status: string | null; created_at: string | null } | null;
  return { ...detail, appeal: a ? { status: a.status ?? "pending", createdAt: a.created_at } : null };
}

/** Send an appeal about one of your decisions. */
export async function submitAppeal(
  ctx: AppealCaller,
  type: AppealType,
  resolutionId: unknown,
  reason: unknown,
): Promise<{ success: true } | WriteFailure> {
  const problem = appealReasonProblem(reason);
  if (problem) return failure(problem, 400);
  const detail = await appealDetail(ctx, type, resolutionId);
  if (!detail) return failure("Resolution not found", 404);
  if (detail.appeal) return failure(APPEAL_TEXT.duplicate, 409);
  const { error } = await createAdminClient()
    .from(type === "flag" ? "flag_appeals" : "report_appeals")
    .insert({ resolution_id: detail.id, user_id: ctx.userId, reason: (reason as string).trim(), status: "pending" });
  if (error) {
    if (error.code === "23505") return failure(APPEAL_TEXT.duplicate, 409);
    console.error("[appeals] insert failed:", error);
    return failure("Failed to submit appeal", 500);
  }
  return { success: true };
}
