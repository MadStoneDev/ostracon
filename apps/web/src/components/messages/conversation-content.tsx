"use client";

import Image from "next/image";
import { ViewableImage } from "@/components/ui/image-viewer";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  IconBan,
  IconBell,
  IconBellOff,
  IconChevronLeft,
  IconDoorExit,
  IconDots,
  IconFlag,
  IconMessageReport,
  IconTrash,
  IconUser,
  IconUserPlus,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { ReactionIcon } from "@/components/ui/reaction-icon";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import ReportButton from "@/components/report-button";
import MessageInput from "@/components/messages/message-input";
import ReportMessageDialog from "@/components/messages/report-message-dialog";
import RequestCard from "@/components/messages/request-card";
import CrisisResources from "@/components/crisis/crisis-resources";
import { formatDateForGrouping, formatMessageTime } from "@ostracon/shared/format-time";
import {
  GROUP_MAX_MEMBERS,
  INBOX_WORDS,
  MESSAGE_PAGE_SIZE,
  blockConfirm,
  groupNoticeText,
  isGroupNotice,
} from "@ostracon/shared/inbox";
import { leaveGroupChat } from "@/actions/conversation-actions";
import { muteConversation, unmuteConversation } from "@/actions/conversation-mute-actions";
import { toggleMessageReaction } from "@/actions/message-reaction-actions";
import { deleteMessage, sendMessage } from "@/actions/message-actions";
import { blockUser } from "@/actions/block-actions";
import { toast } from "@/hooks/use-toast";
import {
  MESSAGE_REACTIONS,
  applyReactionToggle,
  messageReactionByKey,
  summariseMessageReactions,
  type MessageReactionCount,
  type MessageReactionKey,
} from "@ostracon/shared/message-reactions";
import { personName } from "@ostracon/shared/display-name";

type MessageType = {
  id: string;
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  media_url: string | null;
  media_type: string | null;
  media_alt?: string | null;
  is_deleted: boolean | null;
};

type UserType = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
};

type ConversationType = {
  id: string;
  name: string;
  title: string | null;
  is_group: boolean | null;
  messages: MessageType[];
  participants: UserType[];
  /** People who left the group (their old messages, "<name> left"). */
  formerMembers?: UserType[];
};

/**
 * A conversation (Conversation.dc.html): their bubbles on sheet, yours on
 * coral-tint; reactions, and per-message report or delete, from each
 * message's menu (or a long press); GIF, photo and voice from "+"; the
 * message box shows who you're messaging as. The crisis panel shows after
 * a message with self-harm language, and a blocked message explains why.
 */
export default function ConversationContent({
  currentUser,
  currentUserProfile,
  conversation,
  initialMuted = false,
  reactionsMap: initialReactions = {},
  hasOlder = false,
  waitingOnMe = false,
}: {
  currentUser: User;
  currentUserProfile: { username: string; avatar_url: string | null };
  conversation: ConversationType;
  initialMuted?: boolean;
  reactionsMap?: Record<string, MessageReactionCount[]>;
  hasOlder?: boolean;
  /** A message request someone sent you: Accept or Decline in place of the message box. */
  waitingOnMe?: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [messages, setMessages] = useState<MessageType[]>(conversation.messages);
  const [moreToLoad, setMoreToLoad] = useState(hasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [isMuted, setIsMuted] = useState(initialMuted);
  const [reactions, setReactions] = useState(initialReactions);
  const [reporting, setReporting] = useState<MessageType | null>(null);
  const [reportPerson, setReportPerson] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // null: hidden; "sent" / "blocked": the crisis panel after a message
  // with self-harm language.
  const [crisis, setCrisis] = useState<null | "sent" | "blocked">(null);
  const endRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const person = conversation.is_group ? null : (conversation.participants[0] ?? null);
  const handle = person ? personName(person.display_name, person.username) : null;
  const byId = useMemo(
    () => new Map([...(conversation.formerMembers ?? []), ...conversation.participants].map((p) => [p.id, p])),
    [conversation.participants, conversation.formerMembers],
  );

  // Ids with a name to show; a notice from anyone else reloads the members.
  const knownIds = useRef(new Set<string>());
  useEffect(() => {
    knownIds.current = new Set([currentUser.id, ...byId.keys()]);
  }, [currentUser.id, byId]);
  const nameOf = (id: string) => {
    if (id === currentUser.id) return "You";
    const p = byId.get(id);
    return p ? personName(p.display_name, p.username) : null;
  };

  // Leave a group (F.25): the others see "<name> left"; nothing more
  // reaches you from it.
  const leave = async () => {
    const result = await leaveGroupChat(conversation.id);
    if (!result.success) {
      toast({ title: result.error || "Couldn't leave the group. Try again.", variant: "destructive" });
      return;
    }
    toast({ title: INBOX_WORDS.leftToast });
    router.push("/messages");
    router.refresh();
  };

  useEffect(() => {
    const channel = supabase
      .channel(`conversation:${conversation.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation.id}` },
        (payload) => {
          const incoming = payload.new as MessageType;
          stickToBottom.current = true;
          // Someone just joined ("<inviter> added <name>"): load the members again for their name.
          if (isGroupNotice(incoming) && incoming.sender_id && !knownIds.current.has(incoming.sender_id)) router.refresh();
          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation.id}` },
        (payload) => {
          const updated = payload.new as MessageType;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation.id}` },
        (payload) => {
          const gone = (payload.old as { id?: string }).id;
          setMessages((prev) => prev.filter((m) => m.id !== gone));
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversation.id, supabase, router]);

  // New messages scroll into view; loading older ones doesn't.
  useEffect(() => {
    if (stickToBottom.current) endRef.current?.scrollIntoView({ block: "end" });
    stickToBottom.current = false;
  }, [messages]);

  // Reading the conversation marks it read.
  useEffect(() => {
    void supabase
      .from("conversation_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", conversation.id)
      .eq("user_id", currentUser.id);
  }, [conversation.id, currentUser.id, supabase, messages.length]);

  // Sent through the server (rate limit, DM safety tiers, attachment
  // checks). Throws with the reason so the box keeps the text and explains.
  const handleSend = async (
    content: string | null,
    messageType: string,
    mediaUrl: string | null = null,
    mediaAlt: string | null = null,
  ) => {
    if (!content && !mediaUrl) return;
    const result = await sendMessage(conversation.id, { content, messageType, mediaUrl, mediaAlt });
    if (result.showCrisisResources) setCrisis(result.success ? "sent" : "blocked");
    if (!result.success || !result.data) throw new Error(result.error || "Your message wasn't sent. Try again.");
    const sent = result.data as MessageType;
    stickToBottom.current = true;
    setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
  };

  const loadOlder = async () => {
    if (loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    const oldest = messages[0];
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversation.id)
      .lt("created_at", oldest.created_at)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_PAGE_SIZE);
    setLoadingOlder(false);
    if (error) {
      toast({ title: "Couldn't load older messages", variant: "destructive" });
      return;
    }
    const older = ((data ?? []) as MessageType[]).reverse();
    setMoreToLoad(older.length === MESSAGE_PAGE_SIZE);
    if (older.length === 0) return;
    setMessages((prev) => [...older, ...prev]);
    const { data: rows } = await supabase
      .from("message_reactions")
      .select("message_id, user_id, emojis")
      .in("message_id", older.map((m) => m.id))
      .is("removed_at", null);
    if (rows?.length) {
      setReactions((prev) => ({ ...summariseMessageReactions(rows, currentUser.id), ...prev }));
    }
  };

  const handleDelete = async (id: string) => {
    const result = await deleteMessage(id);
    if (!result.success) {
      toast({ title: result.error || "Couldn't delete that message", variant: "destructive" });
      return;
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, is_deleted: true } : m)));
  };

  const toggleMute = async () => {
    const was = isMuted;
    setIsMuted(!was);
    const result = was ? await unmuteConversation(conversation.id) : await muteConversation(conversation.id);
    if (!result.success) {
      setIsMuted(was);
      toast({ title: "Couldn't change that. Try again.", variant: "destructive" });
      return;
    }
    toast({ title: was ? INBOX_WORDS.unmutedToast : INBOX_WORDS.mutedToast });
  };

  // The latest toggle per message: an older answer never overwrites a newer tap.
  const reactSeq = useRef<Record<string, number>>({});
  const react = async (messageId: string, key: MessageReactionKey) => {
    const seq = (reactSeq.current[messageId] ?? 0) + 1;
    reactSeq.current[messageId] = seq;
    const before = reactions[messageId] ?? [];
    setReactions((prev) => ({ ...prev, [messageId]: applyReactionToggle(prev[messageId] ?? [], key) }));
    const result = await toggleMessageReaction(messageId, key);
    if (reactSeq.current[messageId] !== seq) return;
    if (!result.success) {
      setReactions((prev) => ({ ...prev, [messageId]: before }));
      toast({ title: result.error || "Couldn't react", variant: "destructive" });
      return;
    }
    // The server's counts, other people's reactions included.
    if (result.data) setReactions((prev) => ({ ...prev, [messageId]: result.data!.reactions }));
  };

  const block = async () => {
    if (!person) return;
    const result = await blockUser(person.id);
    if (!result.success) {
      toast({ title: result.error || "Couldn't block them", variant: "destructive" });
      return;
    }
    toast({ title: `Blocked ${handle}` });
    router.push("/messages");
    router.refresh();
  };

  // Messages by day.
  const days: { label: string; items: MessageType[] }[] = [];
  for (const m of messages) {
    const label = formatDateForGrouping(new Date(m.created_at));
    const last = days[days.length - 1];
    if (last && last.label === label) last.items.push(m);
    else days.push({ label, items: [m] });
  }

  return (
    // Full screen on phones, like the app (src/lib/shell.ts): no TopBar or bottom nav.
    <div
      data-full-screen
      data-keyboard-fit
      className="-mx-gutter -mt-2 flex h-[100dvh] min-h-[22rem] flex-col overflow-hidden bg-paper md:-mx-6 lg:mx-0 lg:mt-0 lg:h-full"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-rule bg-sheet px-2.5 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-2">
        <Link
          href="/messages"
          aria-label="Back to messages"
          className="press grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-sand lg:hidden"
        >
          <IconChevronLeft size={22} aria-hidden="true" />
        </Link>
        {person ? (
          <Link
            href={`/profile/${person.username}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-pill pr-2 lg:pl-1.5"
          >
            <Avatar src={person.avatar_url} name={person.username} className="size-[38px]" />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-ui-lg font-semibold">
                {personName(person.display_name, person.username)}
              </span>
              <span className="truncate text-ui-xs text-pencil">@{person.username}</span>
            </span>
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:pl-1.5">
            <Avatar name={conversation.name} className="size-[38px]" />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-ui-lg font-semibold">{conversation.name}</span>
              <span className="truncate text-ui-xs text-pencil">
                {conversation.participants.length + 1} people
              </span>
            </span>
          </div>
        )}
        {isMuted && <IconBellOff size={18} className="shrink-0 text-pencil" aria-label="Muted" role="img" />}
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Conversation options">
              <IconDots aria-hidden="true" />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={isMuted ? <IconBell /> : <IconBellOff />} onSelect={toggleMute}>
              {isMuted ? "Unmute conversation" : "Mute conversation"}
            </MenuItem>
            {person && (
              <>
                <MenuItem icon={<IconUser />} onSelect={() => router.push(`/profile/${person.username}`)}>
                  View profile
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<IconFlag />} onSelect={() => setReportPerson(true)}>
                  Report {handle}
                </MenuItem>
                <MenuItem icon={<IconBan />} danger onSelect={() => setConfirmBlock(true)}>
                  Block {handle}
                </MenuItem>
              </>
            )}
            {conversation.is_group && (
              <>
                <MenuItem
                  icon={<IconUserPlus />}
                  disabled={conversation.participants.length + 1 >= GROUP_MAX_MEMBERS}
                  onSelect={() => router.push(`/messages/${conversation.id}/add`)}
                >
                  {INBOX_WORDS.addPeople}
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<IconDoorExit />} danger onSelect={() => setConfirmLeave(true)}>
                  {INBOX_WORDS.leaveGroup}
                </MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-4" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="font-reading text-title">{INBOX_WORDS.conversationEmptyTitle}</p>
            <p className="text-ui text-pencil">{INBOX_WORDS.conversationEmptyBody}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {moreToLoad && (
              <Button variant="ghost" size="sm" className="self-center text-pencil" onClick={loadOlder} loading={loadingOlder}>
                Load older messages
              </Button>
            )}
            {days.map((day) => (
              <section key={day.label} aria-label={day.label} className="flex flex-col gap-2">
                <span className="self-center py-1 text-ui-xs text-pencil">{day.label}</span>
                {day.items.map((m, i) => {
                  const mine = m.sender_id === currentUser.id;
                  const sender = mine ? null : m.sender_id ? byId.get(m.sender_id) : undefined;
                  const prev = day.items[i - 1];
                  if (isGroupNotice(m)) {
                    // "<name> left", "<inviter> added <name>" (You / you for yourself).
                    const text = groupNoticeText(m, nameOf, currentUser.id);
                    if (!text) return null;
                    return (
                      <p key={m.id} className="self-center px-3 py-1 text-center text-ui-xs text-pencil">
                        {text}
                      </p>
                    );
                  }
                  return (
                    <MessageBubble
                      key={m.id}
                      message={m}
                      mine={mine}
                      senderName={
                        conversation.is_group && !mine && prev?.sender_id !== m.sender_id
                          ? sender ? personName(sender.display_name, sender.username) : "Someone"
                          : null
                      }
                      reactions={reactions[m.id] ?? []}
                      onReact={(key) => react(m.id, key)}
                      onReport={() => setReporting(m)}
                      onDelete={() => handleDelete(m.id)}
                    />
                  );
                })}
              </section>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {crisis && (
        <CrisisResources sent={crisis === "sent"} onDismiss={() => setCrisis(null)} className="mx-2.5 mb-2 shrink-0" />
      )}

      {waitingOnMe ? (
        <ul className="shrink-0 border-t border-rule bg-sheet p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <RequestCard
            currentUser={currentUser}
            request={{
              id: conversation.id,
              from: person ? { ...person, display_name: person.display_name ?? null } : null,
              group: null,
              message: messages[messages.length - 1] ?? null,
              createdAt: null,
            }}
            afterDecline={() => {
              router.push("/messages");
              router.refresh();
            }}
          />
        </ul>
      ) : (
        <MessageInput
          onSendMessage={handleSend}
          conversationId={conversation.id}
          currentUser={currentUser}
          username={currentUserProfile.username}
          avatarUrl={currentUserProfile.avatar_url}
        />
      )}

      <ReportMessageDialog
        key={reporting?.id ?? "none"}
        message={reporting}
        senderName={(() => {
          const s = reporting?.sender_id ? byId.get(reporting.sender_id) : null;
          return s ? personName(s.display_name, s.username) : undefined;
        })()}
        onClose={() => setReporting(null)}
      />
      {conversation.is_group && (
        <ConfirmDialog
          open={confirmLeave}
          onOpenChange={setConfirmLeave}
          title={INBOX_WORDS.leaveConfirmTitle}
          description={INBOX_WORDS.leaveConfirmBody}
          confirmLabel={INBOX_WORDS.leaveConfirm}
          variant="destructive"
          onConfirm={leave}
        />
      )}
      {person && (
        <>
          <ReportButton
            type="profile"
            targetId={person.id}
            currentUser={currentUser}
            open={reportPerson}
            onOpenChange={setReportPerson}
            hideTrigger
          />
          <ConfirmDialog
            open={confirmBlock}
            onOpenChange={setConfirmBlock}
            title={blockConfirm(handle ?? "", false).title}
            description={blockConfirm(handle ?? "", false).body}
            confirmLabel="Block"
            variant="destructive"
            onConfirm={block}
          />
        </>
      )}
    </div>
  );
}

function MessageBubble({
  message,
  mine,
  senderName,
  reactions,
  onReact,
  onReport,
  onDelete,
}: {
  message: MessageType;
  mine: boolean;
  senderName: string | null;
  reactions: MessageReactionCount[];
  onReact: (key: MessageReactionKey) => void;
  onReport: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const deleted = !!message.is_deleted;
  const time = formatMessageTime(new Date(message.created_at)).toLowerCase();

  // A long press (touch) or right click opens the message's menu.
  const cancelPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  useEffect(() => cancelPress, []);
  const startPress = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || deleted) return;
    cancelPress();
    pressTimer.current = window.setTimeout(() => setMenuOpen(true), 500);
  };

  const body = (() => {
    if (deleted) return <span className="italic text-pencil">Message deleted</span>;
    const caption = message.content ? <p className="mt-1.5 whitespace-pre-wrap break-words">{message.content}</p> : null;
    switch (message.message_type) {
      case "image":
      case "gif":
        return (
          <>
            <ViewableImage
              src={message.media_url || ""}
              alt={message.media_alt}
              label={message.message_type === "gif" ? "Open GIF" : "Open photo"}
            >
              <Image
                src={message.media_url || ""}
                alt={message.media_alt || (message.message_type === "gif" ? "GIF" : "Photo")}
                width={240}
                height={message.message_type === "gif" ? 200 : 300}
                className="max-h-[300px] w-auto max-w-full rounded-[12px] object-contain"
                unoptimized
              />
            </ViewableImage>
            {caption}
          </>
        );
      case "voice":
        return (
          <>
            <audio controls className="max-w-[240px]" aria-label="Voice message">
              <source src={message.media_url || ""} type="audio/mpeg" />
            </audio>
            {caption}
          </>
        );
      default:
        return <p className="whitespace-pre-wrap break-words">{message.content}</p>;
    }
  })();

  return (
    <div className={cn("flex max-w-[80%] flex-col gap-0.5", mine ? "items-end self-end" : "items-start self-start")}>
      {senderName && <span className="px-1.5 text-ui-xs font-medium text-pencil">{senderName}</span>}
      <div className={cn("group/msg flex items-center gap-1", mine && "flex-row-reverse")}>
        <div
          className={cn(
            "select-text border px-3.5 py-2.5 text-ui-lg leading-[1.45]",
            mine
              ? "rounded-[18px_18px_6px_18px] border-coral/50 bg-coral-tint"
              : "rounded-[18px_18px_18px_6px] border-rule bg-sheet",
          )}
          onPointerDown={startPress}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          onContextMenu={(e) => {
            if (deleted) return;
            e.preventDefault();
            setMenuOpen(true);
          }}
        >
          {body}
        </div>
        {!deleted && (
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger asChild>
              <button
                type="button"
                aria-label="Message options"
                className="press tap-extend grid size-8 shrink-0 place-items-center rounded-full text-pencil opacity-0 transition-opacity hover:bg-sand hover:text-ink focus-visible:opacity-100 group-hover/msg:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-60"
              >
                <IconDots size={18} aria-hidden="true" />
              </button>
            </MenuTrigger>
            <MenuContent align={mine ? "end" : "start"}>
              <MenuLabel>React</MenuLabel>
              {MESSAGE_REACTIONS.map((r) => {
                const picked = reactions.some((x) => x.key === r.key && x.mine);
                return (
                  <MenuItem
                    key={r.key}
                    icon={<ReactionIcon icon={r.icon} active={picked} className={picked ? "!text-coral-ink" : undefined} />}
                    onSelect={() => onReact(r.key)}
                  >
                    {picked ? `Remove ${r.label}` : r.label}
                  </MenuItem>
                );
              })}
              <MenuSeparator />
              {mine ? (
                <MenuItem icon={<IconTrash />} danger onSelect={onDelete}>
                  Delete message
                </MenuItem>
              ) : (
                <MenuItem icon={<IconMessageReport />} danger onSelect={onReport}>
                  Report message
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
        )}
      </div>

      {reactions.length > 0 && (
        <div className={cn("flex flex-wrap gap-1", mine ? "justify-end" : "justify-start")}>
          {reactions.map((r) => {
            const def = messageReactionByKey(r.key);
            if (!def) return null;
            return (
              <button
                key={r.key}
                type="button"
                aria-pressed={r.mine}
                aria-label={`${def.label}, ${r.count}${r.mine ? ", you reacted" : ""}`}
                onClick={() => onReact(r.key)}
                className={cn(
                  "press-reaction tap-extend inline-flex h-7 items-center gap-1 rounded-pill border px-2 text-ui-xs font-medium tabular-nums",
                  r.mine ? "border-coral bg-coral-tint text-ink" : "border-rule bg-sheet text-pencil hover:text-ink",
                )}
              >
                <ReactionIcon icon={def.icon} active={r.mine} size={14} />
                <span key={r.count} className="tick">
                  {r.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <span className="px-1.5 text-[11px] text-pencil">{time}</span>
    </div>
  );
}
