"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Logo } from "@/components/ui/logo";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { personName } from "@ostracon/shared/display-name";
import {
  WELCOME_COMMUNITIES_LABEL,
  WELCOME_EMPTY,
  WELCOME_INTRO,
  WELCOME_PEOPLE_LABEL,
  WELCOME_SKIP,
  welcomeCommunityMeta,
  welcomeDoneLabel,
  welcomeJoinLabel,
  welcomePersonMeta,
  welcomeTitle,
  type WelcomeData,
} from "@ostracon/shared/welcome";

type JoinState = "none" | "joined" | "requested";

/**
 * First run (Welcome.dc.html): join a few communities, follow a few people,
 * then "Go to your feed" (or "Go to Discover" with nothing picked) or "Skip
 * for now". Joins and follows go through the JSON API, as in the app.
 */
export default function WelcomeScreen({ data }: { data: WelcomeData }) {
  const router = useRouter();
  const [joins, setJoins] = useState<Record<string, JoinState>>({});
  const [follows, setFollows] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Shown once per account: record it as soon as it's on screen.
  useEffect(() => {
    fetch("/api/welcome", { method: "POST", credentials: "same-origin" }).catch(() => {});
  }, []);

  const picked =
    Object.values(joins).filter((s) => s !== "none").length + Object.values(follows).filter(Boolean).length;
  const done = picked > 0 ? "/explore?tab=following" : "/explore?tab=discover";

  async function toggleJoin(name: string, id: string) {
    if (busy) return;
    const state = joins[id] ?? "none";
    setBusy(id);
    try {
      const res = await fetch(`/api/communities/${encodeURIComponent(name)}/join`, {
        method: state === "none" ? "POST" : "DELETE",
        credentials: "same-origin",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : "");
      const next: JoinState = body.status === "joined" ? "joined" : body.status === "requested" ? "requested" : "none";
      setJoins((j) => ({ ...j, [id]: next }));
    } catch (e) {
      toast({ title: (e as Error).message || "Couldn't do that. Try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  async function toggleFollow(id: string) {
    if (busy) return;
    const on = !!follows[id];
    setBusy(id);
    try {
      const res = await fetch(`/api/users/${id}/follow`, { method: on ? "DELETE" : "PUT", credentials: "same-origin" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : "");
      }
      setFollows((f) => ({ ...f, [id]: !on }));
    } catch (e) {
      toast({ title: (e as Error).message || "Couldn't do that. Try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  const empty = data.communities.length === 0 && data.people.length === 0;

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <main className="mx-auto flex w-full max-w-[34rem] flex-1 flex-col gap-[14px] px-5 pb-4 pt-7">
        <Logo size={40} wordmark={false} />
        <h1 className="font-reading text-[30px] font-medium leading-tight">{welcomeTitle(data.name)}</h1>
        <p className="text-ui-lg leading-normal text-pencil">{WELCOME_INTRO}</p>

        {empty && <p className="text-ui text-pencil">{WELCOME_EMPTY}</p>}

        {data.communities.length > 0 && (
          <>
            <h2 className="pt-1.5 text-label uppercase text-pencil">{WELCOME_COMMUNITIES_LABEL}</h2>
            {data.communities.map((c) => {
              const state = joins[c.id] ?? "none";
              return (
                <div key={c.id} className="flex items-center gap-3 rounded-card border border-rule bg-sheet p-3">
                  <Avatar src={c.avatarUrl} name={c.displayName} shape="community" size="lg" className="size-[46px]" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-ui-lg font-semibold">{c.displayName}</span>
                    <span className="text-ui-xs text-pencil">{welcomeCommunityMeta(c)}</span>
                  </span>
                  <PickButton on={state !== "none"} loading={busy === c.id} onClick={() => toggleJoin(c.name, c.id)}>
                    {welcomeJoinLabel(c.joinType, state)}
                  </PickButton>
                </div>
              );
            })}
          </>
        )}

        {data.people.length > 0 && (
          <>
            <h2 className="pt-1.5 text-label uppercase text-pencil">{WELCOME_PEOPLE_LABEL}</h2>
            {data.people.map((p) => (
              <div key={p.id} className="flex items-center gap-3 p-1">
                <Avatar src={p.avatarUrl} name={p.username} size="md" className="size-11" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-ui-lg font-semibold">{personName(p.displayName, p.username)}</span>
                  <span className="truncate text-ui-xs text-pencil">{welcomePersonMeta(p)}</span>
                </span>
                <PickButton on={!!follows[p.id]} loading={busy === p.id} onClick={() => toggleFollow(p.id)}>
                  {follows[p.id] ? "Following" : "Follow"}
                </PickButton>
              </div>
            ))}
          </>
        )}
      </main>

      <div className="sticky bottom-0 border-t border-rule bg-sheet px-5 pb-6 pt-3">
        <div className="mx-auto flex w-full max-w-[34rem] flex-col gap-1.5">
          <button
            type="button"
            onClick={() => router.push(done)}
            className="press flex h-[50px] items-center justify-center rounded-pill bg-coral text-ui-lg font-medium text-on-coral"
          >
            {welcomeDoneLabel(picked)}
          </button>
          <Link href="/explore" className="press self-center rounded-pill p-2 text-ui text-pencil hover:text-ink">
            {WELCOME_SKIP}
          </Link>
        </div>
      </div>
    </div>
  );
}

function PickButton({
  on,
  loading,
  onClick,
  children,
}: {
  on: boolean;
  loading: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={loading}
      onClick={onClick}
      className={cn(
        "press tap-extend h-9 shrink-0 rounded-pill border px-[14px] text-ui font-medium transition-colors duration-200 ease-out disabled:opacity-60",
        on ? "border-rule-strong bg-transparent text-pencil" : "border-coral bg-coral text-on-coral",
      )}
    >
      {children}
    </button>
  );
}
