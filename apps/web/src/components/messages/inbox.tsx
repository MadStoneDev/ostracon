"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { IconBellOff, IconEdit, IconMessages } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs, tabId, tabPanelId } from "@/components/ui/tabs";
import RequestCard from "@/components/messages/request-card";
import {
  chatRowPreview,
  conversationName,
  inboxTime,
  isConversationUnread,
} from "@ostracon/shared/inbox";
import type { Inbox as InboxData, InboxChat } from "@/lib/server/inbox";

type Tab = "chats" | "requests";

/**
 * The messages inbox (Inbox.dc.html): Chats and Requests tabs. Chat rows
 * show the avatar, name, last message, time and an unread dot; requests
 * are cards with Accept, Decline and report or block. On desktop it's the
 * left pane, with the open conversation highlighted.
 */
export default function Inbox({
  inbox,
  currentUser,
  error,
}: {
  inbox: InboxData;
  currentUser: User;
  error?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = useState<Tab>("chats");
  const [chats, setChats] = useState<InboxChat[]>(inbox.chats);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const requests = inbox.requests.filter((r) => !hidden.has(r.id));
  const openId = pathname?.match(/^\/messages\/([^/]+)/)?.[1] ?? null;

  // The server's list wins whenever it's fetched again (router.refresh()).
  const [serverChats, setServerChats] = useState(inbox.chats);
  if (serverChats !== inbox.chats) {
    setServerChats(inbox.chats);
    setChats(inbox.chats);
  }

  // A conversation you've just left counts as read.
  const [lastOpen, setLastOpen] = useState(openId);
  if (lastOpen !== openId) {
    setLastOpen(openId);
    if (lastOpen) {
      const now = new Date().toISOString();
      setChats((prev) => prev.map((c) => (c.id === lastOpen ? { ...c, lastReadAt: now } : c)));
    }
  }

  // New messages move their chat to the top; one in a chat we don't have
  // (a new request or conversation) fetches the list again.
  const supabase = useMemo(() => createClient(), []);
  useEffect(() => {
    const channel = supabase
      .channel(`inbox:${currentUser.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as InboxChat["lastMessage"] & { conversation_id: string };
        if (!m) return;
        setChats((prev) => {
          const found = prev.find((c) => c.id === m.conversation_id);
          if (!found) {
            router.refresh();
            return prev;
          }
          const updated: InboxChat = {
            ...found,
            lastMessage: m,
            lastMessageAt: m.created_at,
            lastReadAt:
              m.conversation_id === window.location.pathname.split("/")[2] ? m.created_at : found.lastReadAt,
          };
          return [updated, ...prev.filter((c) => c.id !== m.conversation_id)];
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, currentUser.id, router]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-col gap-3 px-1 pb-0 pt-2 lg:px-4 lg:pt-4">
        <div className="flex items-center justify-between">
          <h1 className="font-reading text-h1 font-medium">Messages</h1>
          <Button asChild variant="secondary" size="icon" aria-label="New message">
            <Link href="/messages/new">
              <IconEdit aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <Tabs<Tab>
          ariaLabel="Messages"
          idBase="inbox"
          value={tab}
          onChange={setTab}
          items={[
            { value: "chats", label: "Chats" },
            {
              value: "requests",
              label: requests.length ? `Requests · ${requests.length}` : "Requests",
            },
          ]}
        />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-1.5 lg:px-2">
        {error && (
          <p role="alert" className="m-4 text-ui text-pencil">
            {error}
          </p>
        )}

        {tab === "chats" ? (
          <div role="tabpanel" id={tabPanelId("inbox", "chats")} aria-labelledby={tabId("inbox", "chats")}>
            {chats.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <IconMessages size={36} className="text-pencil" aria-hidden="true" />
                <p className="font-reading text-title">No conversations yet</p>
                <p className="text-ui text-pencil">Message someone you follow to start one.</p>
                <Button asChild variant="secondary" size="sm">
                  <Link href="/messages/new">New message</Link>
                </Button>
              </div>
            ) : (
              <ul className="flex flex-col">
                {chats.map((chat) => (
                  <ChatRow
                    key={chat.id}
                    chat={chat}
                    viewerId={currentUser.id}
                    active={chat.id === openId}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div
            role="tabpanel"
            id={tabPanelId("inbox", "requests")}
            aria-labelledby={tabId("inbox", "requests")}
            className="flex flex-col gap-2.5 px-1 pt-2"
          >
            <p className="mx-1.5 text-ui-sm leading-relaxed text-pencil">
              People you don&apos;t follow land here. They can&apos;t see you&apos;ve read it until you
              accept.
            </p>
            {requests.length === 0 ? (
              <p className="my-6 text-center text-ui text-pencil">No requests right now.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {requests.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    currentUser={currentUser}
                    onResolved={(id) => setHidden((prev) => new Set(prev).add(id))}
                  />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ChatRow({ chat, viewerId, active }: { chat: InboxChat; viewerId: string; active: boolean }) {
  const name = conversationName(chat.title, chat.isGroup, chat.others);
  const unread = !active && isConversationUnread(chat.lastMessage, viewerId, chat.lastReadAt);
  const person = chat.isGroup ? null : chat.others[0];
  const time = inboxTime(chat.lastMessageAt);

  return (
    <li>
      <Link
        href={`/messages/${chat.id}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "press flex min-h-[72px] items-center gap-3 rounded-card p-2 transition-colors duration-160 ease-out hover:bg-sand/60",
          active && "bg-sand hover:bg-sand",
        )}
      >
        <Avatar src={person?.avatar_url} name={chat.isGroup ? name : person?.username || name} className="size-12" />
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("flex min-w-0 items-center gap-1 text-ui-lg", unread ? "font-semibold" : "font-medium")}>
              <span className="truncate">{name}</span>
              {chat.muted && (
                <IconBellOff size={14} className="shrink-0 text-pencil" aria-label="Muted" role="img" />
              )}
            </span>
            {time && <span className="shrink-0 text-ui-xs text-pencil">{time}</span>}
          </span>
          <span className={cn("truncate text-ui", unread ? "text-ink" : "text-pencil")}>
            {chatRowPreview(chat.lastMessage, viewerId)}
          </span>
        </span>
        {unread && (
          <span className="size-2.5 shrink-0 rounded-full bg-coral">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </Link>
    </li>
  );
}
