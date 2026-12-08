/* eslint-disable @typescript-eslint/no-explicit-any -- rows from untyped Supabase queries */
import { createClient } from "@/utils/supabase/server";
import { IconHistory } from "@tabler/icons-react";
import { AdminCard, AdminEmpty, AdminHeader, Pill } from "@/components/admin/admin-ui";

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
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Audit log"
        description={
          <>
            Every privileged action, newest first. Filter via{" "}
            <code className="rounded-sm bg-sand px-1 font-mono text-ui-sm text-ink">?action=user.</code> or{" "}
            <code className="rounded-sm bg-sand px-1 font-mono text-ui-sm text-ink">?actor=&lt;uuid&gt;</code>.
          </>
        }
      />

      {!entries || entries.length === 0 ? (
        <AdminEmpty icon={<IconHistory stroke={1.5} />} title="No audit entries yet." />
      ) : (
        <AdminCard as="ul">
          {entries.map((e: any) => (
            <li key={e.id} className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Pill tone="accent" className="font-mono">
                  {e.action}
                </Pill>
                {e.target_type && (
                  <span className="font-mono text-ui-sm text-pencil">
                    {e.target_type}:{String(e.target_id).slice(0, 8)}
                  </span>
                )}
                <span className="ml-auto text-ui-sm tabular-nums text-pencil">
                  {new Date(e.created_at).toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-ui">
                <span className="text-pencil">by</span>
                <span className="font-semibold text-ink">
                  @{e.actor?.username ?? "deleted-user"}
                </span>
                {e.reason && <span className="text-pencil">— {e.reason}</span>}
              </div>
              {e.metadata && Object.keys(e.metadata).length > 0 && (
                <details className="text-ui-sm text-pencil">
                  <summary className="-ml-2 inline-flex min-h-tap cursor-pointer items-center rounded-pill px-2 font-medium transition-colors duration-160 ease-out hover:bg-sand hover:text-ink">
                    metadata
                  </summary>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-field bg-paper p-3 font-mono text-ui-xs text-ink">
                    {JSON.stringify(e.metadata, null, 2)}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </AdminCard>
      )}
    </div>
  );
}
