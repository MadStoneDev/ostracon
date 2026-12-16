"use client";

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { formatCount } from "@ostracon/shared/format-count";
import { personName } from "@ostracon/shared/display-name";
import {
  COMMENTS_TAB,
  placeholderPeopleTabs,
  type PeopleTab,
  type PostPeoplePage,
  type PostPerson,
} from "@ostracon/shared/post-people";
import { reactionByKey } from "@ostracon/shared/reactions";

type TabState = { people: PostPerson[]; nextCursor: string | null; loading: boolean; error: boolean };

/**
 * Who reacted (F.33; F.18's people sheet): opened by a right-click or long
 * press on the reaction bar, or the post menu. Tabs: All, then each emoji
 * used (most used first, emoji and count), then Comments, then Reposts (tap
 * to switch). Rows: avatar, name, and their emoji at the right. Loads
 * GET /api/posts/:id/people page by page; accounts you blocked or muted
 * aren't listed.
 */
export function PostPeopleSheet({
  postId,
  open,
  onOpenChange,
  initialTab,
}: {
  postId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The tab to open on ("reactions" for All, a reaction key, "comments", "reposts"). */
  initialTab: string;
}) {
  const [tab, setTab] = React.useState(initialTab);
  const [tabs, setTabs] = React.useState<PeopleTab[] | null>(null);
  const [byTab, setByTab] = React.useState<Record<string, TabState>>({});
  const [prevOpen, setPrevOpen] = React.useState(open);
  // First pages already asked for in this opening (state lands after the fetch).
  const requested = React.useRef(new Set<string>());

  // Each opening starts fresh on the tab that was pressed.
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTab(initialTab);
      setByTab({});
    }
  }

  // Fetches a page; state changes only once it has answered.
  const fetchPage = React.useCallback(
    async (key: string, cursor: string | null) => {
      try {
        const qs = new URLSearchParams({ tab: key });
        if (cursor) qs.set("cursor", cursor);
        const res = await fetch(`/api/posts/${postId}/people?${qs}`, { credentials: "same-origin" });
        if (!res.ok) throw new Error(String(res.status));
        const page = (await res.json()) as PostPeoplePage;
        setTabs(page.tabs);
        setByTab((s) => ({
          ...s,
          [key]: {
            people: cursor ? [...(s[key]?.people ?? []), ...page.people] : page.people,
            nextCursor: page.nextCursor,
            loading: false,
            error: false,
          },
        }));
      } catch {
        setByTab((s) => ({
          ...s,
          [key]: { people: s[key]?.people ?? [], nextCursor: s[key]?.nextCursor ?? null, loading: false, error: true },
        }));
      }
    },
    [postId],
  );

  // From a click: show the spinner at once, then fetch.
  const load = (key: string, cursor: string | null) => {
    setByTab((s) => ({
      ...s,
      [key]: { people: s[key]?.people ?? [], nextCursor: s[key]?.nextCursor ?? null, loading: true, error: false },
    }));
    void fetchPage(key, cursor);
  };

  React.useEffect(() => {
    if (!open) {
      requested.current.clear();
      return;
    }
    if (requested.current.has(tab)) return;
    requested.current.add(tab);
    void fetchPage(tab, null);
  }, [open, tab, fetchPage]);

  const stored = byTab[tab];
  // Not answered yet: the first page is loading.
  const current: TabState = stored ?? { people: [], nextCursor: null, loading: true, error: false };

  const tabList: PeopleTab[] = tabs ?? placeholderPeopleTabs(tab);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Who reacted" className="sm:max-h-[70dvh]">
        <div role="tablist" aria-label="Reactions, comments and reposts" className="flex gap-1 overflow-x-auto border-b border-rule px-gutter sm:px-6">
          {tabList.map((t) => {
            const selected = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`people-tab-${t.key}`}
                aria-selected={selected}
                aria-controls="people-panel"
                aria-label={`${t.label}, ${t.count}`}
                onClick={() => setTab(t.key)}
                className={cn(
                  "-mb-px inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-2.5 font-sans text-ui-sm font-medium",
                  selected ? "border-coral text-ink" : "border-transparent text-pencil hover:text-ink",
                )}
              >
                {t.emoji ? <span aria-hidden="true" className="text-[18px] leading-none">{t.emoji}</span> : <span>{t.label}</span>}
                <span className="tabular-nums" aria-hidden="true">{formatCount(t.count)}</span>
              </button>
            );
          })}
        </div>

        <div
          id="people-panel"
          role="tabpanel"
          aria-labelledby={`people-tab-${tab}`}
          className="min-h-48 overflow-y-auto px-gutter pb-2 sm:px-6"
        >
          {current.people.length ? (
            <ul className="flex flex-col">
              {current.people.map((p) => {
                const name = personName(p.displayName, p.username);
                const reaction = reactionByKey(p.reaction);
                return (
                  <li key={p.id} className="border-b border-sand">
                    <Link
                      href={`/profile/${p.username}`}
                      className="flex min-h-14 items-center gap-3 py-2 text-ui-lg font-medium hover:text-coral-ink"
                    >
                      <Avatar src={p.avatarUrl} name={name} size="md" />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      {reaction && (
                        <span className="shrink-0 text-[22px] leading-none" role="img" aria-label={reaction.label}>
                          {reaction.emoji}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {current.loading ? (
            <p className="py-6 text-center text-ui text-pencil" role="status">Loading…</p>
          ) : current.error ? (
            <p className="py-6 text-center text-ui text-pencil" role="status">
              Couldn&rsquo;t load this.{" "}
              <button type="button" className="underline" onClick={() => load(tab, current.nextCursor)}>
                Try again
              </button>
            </p>
          ) : current.people.length === 0 ? (
            <p className="py-6 text-center text-ui text-pencil" role="status">
              {tab === COMMENTS_TAB ? "No comments yet." : "No one yet."}
            </p>
          ) : current.nextCursor ? (
            <div className="py-3 text-center">
              <button
                type="button"
                onClick={() => load(tab, current.nextCursor)}
                className="min-h-tap rounded-pill px-4 text-ui text-coral-ink hover:bg-sand"
              >
                Show more
              </button>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
