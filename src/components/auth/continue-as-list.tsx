"use client";

import * as React from "react";
import { IconChevronRight, IconLoader2 } from "@tabler/icons-react";

import { Avatar } from "@/components/ui/avatar";
import { switchAccount } from "@/actions/account-actions";
import { AFTER_SWITCH_PATH, loadFresh } from "@/lib/accounts/switching";

/**
 * On the sign-in page when nobody is active but other accounts are still
 * signed in on this browser: "Continue as @handle".
 */
export function ContinueAsList({
  accounts,
}: {
  accounts: { id: string; username: string; avatarUrl: string | null }[];
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <section aria-labelledby="continue-as" className="flex flex-col gap-2">
      <h2 id="continue-as" className="text-label uppercase text-pencil">
        Signed in on this browser
      </h2>
      <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-card border border-rule bg-sheet">
        {accounts.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              disabled={!!busy}
              onClick={async () => {
                setBusy(a.id);
                setError(null);
                const result = await switchAccount(a.id).catch(() => ({ ok: false as const, error: "Please try again." }));
                if (result.ok) {
                  loadFresh(AFTER_SWITCH_PATH);
                  return;
                }
                setError(result.error);
                setBusy(null);
              }}
              className="press flex min-h-[56px] w-full items-center gap-3 px-3 text-left hover:bg-sand disabled:opacity-60"
            >
              <Avatar src={a.avatarUrl} name={a.username} size="sm" className="size-9" />
              <span className="flex-1 text-ui-lg">
                Continue as <span className="font-semibold">@{a.username}</span>
              </span>
              {busy === a.id ? (
                <IconLoader2 size={20} className="animate-spin text-pencil" aria-label="Signing in" />
              ) : (
                <IconChevronRight size={20} className="text-pencil" aria-hidden="true" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-ui text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
