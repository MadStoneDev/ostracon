import { createClient } from "@/utils/supabase/server";
import { IconHistory } from "@tabler/icons-react";

interface PageProps {
  searchParams: Promise<{ actor?: string; action?: string }>;
}

export default async function AdminAudit({ searchParams }: PageProps) {
  const { actor, action } = await searchParams;
  const supabase = await createClient();

  let q = supabase
    .from("moderation_audit_log")
    .select(`id, action, target_type, target_id, reason, metadata, created_at,
             actor:actor_id ( username, avatar_url )`)
    .order("created_at", { ascending: false })
    .limit(200);

  if (actor) q = q.eq("actor_id", actor);
  if (action) q = q.ilike("action", `${action}%`);

  const { data: entries } = await q;

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-bold">Audit log</h1>
        <p className="text-sm opacity-60">
          Every privileged action, newest first. Filter via{" "}
          <code className="text-xs bg-neutral-100 dark:bg-neutral-800 px-1 rounded">?action=user.</code>{" "}
          or{" "}
          <code className="text-xs bg-neutral-100 dark:bg-neutral-800 px-1 rounded">?actor=&lt;uuid&gt;</code>.
        </p>
      </header>

      {!entries || entries.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
          <IconHistory size={32} className="mx-auto opacity-30 mb-3" />
          <p className="text-sm opacity-60">No audit entries yet.</p>
        </div>
      ) : (
        <ul className="grid gap-1">
          {entries.map((e: any) => (
            <li
              key={e.id}
              className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 font-mono text-xs grid gap-1"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold">
                  {e.action}
                </span>
                {e.target_type && (
                  <span className="opacity-60">
                    {e.target_type}:{String(e.target_id).slice(0, 8)}
                  </span>
                )}
                <span className="opacity-50 ml-auto">
                  {new Date(e.created_at).toLocaleString()}
                </span>
              </div>
              <div className="text-sans text-[11px] flex items-center gap-2 flex-wrap">
                <span className="opacity-60">by</span>
                <span className="font-semibold">
                  @{e.actor?.username ?? "deleted-user"}
                </span>
                {e.reason && <span className="opacity-70">— {e.reason}</span>}
              </div>
              {e.metadata && Object.keys(e.metadata).length > 0 && (
                <details className="text-[10px] opacity-60">
                  <summary className="cursor-pointer hover:opacity-100">metadata</summary>
                  <pre className="mt-1 whitespace-pre-wrap">
                    {JSON.stringify(e.metadata, null, 2)}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
