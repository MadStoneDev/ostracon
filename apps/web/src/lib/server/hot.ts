import { getRedis } from "@/utils/redis/client";
import { createAdminClient } from "@/utils/supabase/admin";
import { HOT_POOL_SIZE, HOT_REFRESH_MS } from "@ostracon/shared/feeds";

/**
 * Hot (F.23): everyone's ranking, worked out by the database
 * (hot_candidates, migration 022) with the service role and cached in
 * Valkey. A ranking older than HOT_REFRESH_MS (five minutes) is replaced by
 * the next request that needs it (one at a time, behind a lock; the others
 * keep using the old one meanwhile), or by GET /api/cron/hot-refresh. Each
 * ranking is also kept by its time for half an hour, so a scroll that
 * started on it pages through the same list. If Valkey is down, the ranking
 * is kept in this server's memory instead: Hot never fails because of the
 * cache. Each reader's blocks, mutes, tags and NSFW opt-in are applied
 * afterwards (src/lib/server/feeds.ts). Server only.
 */

export type HotRanking = {
  /** When it was worked out (ISO). */
  asOf: string;
  /** [post id, score], best first. */
  items: [string, number][];
};

const CURRENT_KEY = "hot:v1:current";
const LOCK_KEY = "hot:v1:lock";
const snapshotKey = (asOf: string) => `hot:v1:at:${asOf}`;
/** How long a ranking stays available to scrolls that started on it. */
const SNAPSHOT_SECONDS = 30 * 60;

let inMemory: HotRanking | null = null;

function isRanking(value: unknown): value is HotRanking {
  if (!value || typeof value !== "object") return false;
  const r = value as HotRanking;
  return (
    typeof r.asOf === "string" &&
    !Number.isNaN(Date.parse(r.asOf)) &&
    Array.isArray(r.items) &&
    r.items.every((i) => Array.isArray(i) && typeof i[0] === "string" && typeof i[1] === "number")
  );
}

function parse(raw: string | null): HotRanking | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return isRanking(value) ? value : null;
  } catch {
    return null;
  }
}

export function isFresh(ranking: HotRanking, now = Date.now()): boolean {
  return now - Date.parse(ranking.asOf) < HOT_REFRESH_MS;
}

/** Ask the database for the ranking as of now. */
export async function computeHotRanking(asOf: Date = new Date()): Promise<HotRanking> {
  const { data, error } = await createAdminClient().rpc("hot_candidates", {
    p_as_of: asOf.toISOString(),
    p_limit: HOT_POOL_SIZE,
  });
  if (error) throw new Error(`hot_candidates: ${error.message}`);
  const items = ((data ?? []) as { id: string; score: number | string }[]).map(
    (r): [string, number] => [r.id, Number(r.score)],
  );
  return { asOf: asOf.toISOString(), items };
}

/** Rank again now and store it (the cron route, and stale reads). */
export async function refreshHotRanking(): Promise<HotRanking> {
  const ranking = await computeHotRanking();
  inMemory = ranking;
  try {
    const json = JSON.stringify(ranking);
    const redis = getRedis();
    await Promise.all([
      redis.set(CURRENT_KEY, json, "EX", 3600),
      redis.set(snapshotKey(ranking.asOf), json, "EX", SNAPSHOT_SECONDS),
    ]);
  } catch (error) {
    console.error("[hot] couldn't store the ranking in Valkey:", error);
  }
  return ranking;
}

/**
 * The ranking to page through: the one a scroll started on (`asOf`, from
 * its cursor) if it's still kept, otherwise the current one, ranked again
 * first if it's more than five minutes old.
 */
export async function hotRanking(asOf?: string | null): Promise<HotRanking> {
  try {
    const redis = getRedis();
    if (asOf) {
      const snapshot = parse(await redis.get(snapshotKey(asOf)));
      if (snapshot) return snapshot;
    }
    const current = parse(await redis.get(CURRENT_KEY));
    if (current && isFresh(current)) return current;
    const locked = await redis.set(LOCK_KEY, "1", "PX", 30_000, "NX");
    if (locked === "OK") {
      try {
        return await refreshHotRanking();
      } finally {
        await redis.del(LOCK_KEY).catch(() => {});
      }
    }
    // Someone else is ranking right now: the old one will do meanwhile.
    if (current) return current;
    return await computeHotRanking();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("hot_candidates")) throw error;
    console.error("[hot] Valkey unavailable, ranking in memory:", error);
  }
  if (inMemory && (inMemory.asOf === asOf || isFresh(inMemory))) return inMemory;
  inMemory = await computeHotRanking();
  return inMemory;
}

/** Tests: forget the in-memory ranking. */
export function resetHotMemory() {
  inMemory = null;
}
