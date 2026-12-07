"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";
import React, { useState, useEffect, useRef } from "react";

import { User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";

import {
  IconArrowLeft,
  IconBell,
  IconBellOff,
  IconDotsVertical,
  IconFlag,
} from "@tabler/icons-react";
import UserAvatar from "@/components/ui/user-avatar";
import MessageInput from "@/components/messages/message-input";
import { formatMessageTime, formatDateForGrouping } from "@/utils/format-time";
import { muteConversation, unmuteConversation } from "@/actions/conversation-mute-actions";
import { toggleMessageReaction } from "@/actions/message-reaction-actions";
import { sendMessage, deleteMessage } from "@/actions/message-actions";
import ReportMessageDialog from "@/components/messages/report-message-dialog";
import CrisisResources from "@/components/messages/crisis-resources";
import { toast } from "@/hooks/use-toast";

// Types
type ConversationType = {
  id: string;
  name: string;
  title: string | null;
  is_group: boolean | null;
  messages: MessageType[];
  participants: UserType[];
};

type MessageType = {
  id: string;
  content: string | null;
  created_at: string;
  sender_id: string | null;
  message_type: string;
  media_url: string | null;
  media_type: string | null;
  is_deleted: boolean | null;
};

type UserType = {
  id: string;
  username: string;
  avatar_url: string | null;
};

type ReactionInfo = {
  emoji: string;
  count: number;
  userReacted: boolean;
};

type ConversationContentProps = {
  currentUser: User;
  currentUserProfile: any;
  conversation: ConversationType;
  initialMuted?: boolean;
  reactionsMap?: Record<string, ReactionInfo[]>;
};

const PRESET_EMOJIS = ["\u2764\uFE0F", "\uD83D\uDC4D", "\uD83D\uDE02", "\uD83D\uDD25", "\uD83D\uDE22"];

export default function ConversationContent({
  currentUser,
  currentUserProfile,
  conversation,
  initialMuted = false,
  reactionsMap: initialReactionsMap = {},
}: ConversationContentProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<MessageType[]>(
    conversation.messages,
  );
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);
  const [isMuted, setIsMuted] = useState(initialMuted);
  const [reactionsMap, setReactionsMap] = useState<Record<string, ReactionInfo[]>>(initialReactionsMap);
  const [reportingMessage, setReportingMessage] = useState<MessageType | null>(null);
  // null: hidden; "sent" / "blocked": show crisis resources after a message
  // with self-harm language.
  const [crisis, setCrisis] = useState<null | "sent" | "blocked">(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  // Subscribe to message changes (insert, update, delete)
  useEffect(() => {
    const channel = supabase
      .channel(`conversation:${conversation.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          const incoming = payload.new as MessageType;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === (payload.new as MessageType).id
                ? (payload.new as MessageType)
                : msg,
            ),
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          setMessages((prev) =>
            prev.filter((msg) => msg.id !== (payload.old as any).id),
          );
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversation.id, supabase]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Update last read timestamp when viewing messages
  useEffect(() => {
    const updateLastRead = async () => {
      await supabase
        .from("conversation_participants")
        .update({ last_read_at: new Date().toISOString() })
        .eq("conversation_id", conversation.id)
        .eq("user_id", currentUser.id);
    };

    updateLastRead();
  }, [conversation.id, currentUser.id, supabase]);

  // Sending goes through the sendMessage server action (rate limit, DM safety
  // tiers, attachment checks). Throws on failure so the input keeps the
  // unsent text and shows the reason (for a blocked message, a plain
  // explanation of why).
  const handleSendMessage = async (
    content: string | null,
    messageType: string,
    mediaUrl: string | null = null,
  ) => {
    if (!content && !mediaUrl) return;

    const result = await sendMessage(conversation.id, {
      content,
      messageType,
      mediaUrl,
    });

    if (result.showCrisisResources) {
      setCrisis(result.success ? "sent" : "blocked");
    }

    if (!result.success || !result.data) {
      throw new Error(result.error || "Failed to send message");
    }

    const sent = result.data as MessageType;
    setMessages((prev) =>
      prev.some((m) => m.id === sent.id) ? prev : [...prev, sent],
    );
  };

  const loadMoreMessages = async () => {
    if (loadingMoreMessages || messages.length === 0) return;

    setLoadingMoreMessages(true);

    try {
      // Get the oldest message we have
      const oldestMessage = messages.reduce((prev, current) => {
        return new Date(prev.created_at) < new Date(current.created_at)
          ? prev
          : current;
      });

      // Load messages older than this one
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversation.id)
        .lt("created_at", oldestMessage.created_at)
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) throw error;

      if (data.length > 0) {
        // Add older messages to the beginning of the list
        setMessages((prev) => [...data.reverse(), ...prev]);
      }
    } catch (error) {
      console.error("Error loading more messages:", error);
    } finally {
      setLoadingMoreMessages(false);
    }
  };

  // Delete a message
  const handleDeleteMessage = async (messageId: string) => {
    const result = await deleteMessage(messageId);
    if (!result.success) {
      toast({
        title: result.error || "Failed to delete message",
        variant: "destructive",
      });
      return;
    }
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === messageId ? { ...msg, is_deleted: true } : msg,
      ),
    );
  };

  const handleToggleMute = async () => {
    const wasMuted = isMuted;
    setIsMuted(!wasMuted);

    const result = wasMuted
      ? await unmuteConversation(conversation.id)
      : await muteConversation(conversation.id);

    if (!result.success) {
      setIsMuted(wasMuted);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    // Optimistic update
    setReactionsMap((prev) => {
      const current = prev[messageId] || [];
      const existingIdx = current.findIndex((r) => r.emoji === emoji);

      if (existingIdx >= 0) {
        const existing = current[existingIdx];
        if (existing.userReacted) {
          // Remove our reaction
          const newCount = existing.count - 1;
          if (newCount === 0) {
            return { ...prev, [messageId]: current.filter((_, i) => i !== existingIdx) };
          }
          const updated = [...current];
          updated[existingIdx] = { ...existing, count: newCount, userReacted: false };
          return { ...prev, [messageId]: updated };
        } else {
          // Add our reaction
          const updated = [...current];
          updated[existingIdx] = { ...existing, count: existing.count + 1, userReacted: true };
          return { ...prev, [messageId]: updated };
        }
      } else {
        // New emoji
        return {
          ...prev,
          [messageId]: [...current, { emoji, count: 1, userReacted: true }],
        };
      }
    });

    await toggleMessageReaction(messageId, emoji);
  };

  // Group messages by date
  const groupedMessages = messages.reduce(
    (groups: Record<string, MessageType[]>, message) => {
      const date = formatDateForGrouping(new Date(message.created_at));
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(message);
      return groups;
    },
    {},
  );

  // Go back to messages list
  const handleBack = () => {
    router.push("/messages");
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-3 border-b border-dark/10 dark:border-light/10 flex items-center">
        <button
          onClick={handleBack}
          className="mr-2 p-1 rounded-full hover:bg-dark/10 dark:hover:bg-light/10"
        >
          <IconArrowLeft size={24} />
        </button>

        <div className="flex items-center flex-grow">
          {conversation.is_group ? (
            <div className="w-10 h-10 rounded-full bg-dark/10 dark:bg-light/10 flex items-center justify-center">
              <span className="text-xl font-bold">
                {conversation.name.charAt(0)}
              </span>
            </div>
          ) : (
            <UserAvatar
              username={conversation.participants[0]?.username || "Unknown"}
              avatar_url={conversation.participants[0]?.avatar_url || ""}
              avatarSize="w-10 h-10"
              textSize="text-lg"
            />
          )}

          <div className="ml-3">
            <h2 className="font-semibold">{conversation.name}</h2>
            {conversation.is_group && (
              <p className="text-xs text-dark/60 dark:text-light/60">
                {conversation.participants.length + 1} members
              </p>
            )}
          </div>
        </div>

        <button
          onClick={handleToggleMute}
          className="p-2 rounded-full hover:bg-dark/10 dark:hover:bg-light/10 transition-colors"
          title={isMuted ? "Unmute conversation" : "Mute conversation"}
        >
          {isMuted ? (
            <IconBellOff size={20} className="text-dark/60 dark:text-light/60" />
          ) : (
            <IconBell size={20} className="text-dark/60 dark:text-light/60" />
          )}
        </button>
      </div>

      {/* Messages */}
      <div className="flex-grow overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-dark/60 dark:text-light/60">
            <p>No messages yet</p>
            <p className="text-sm mt-2">
              Send a message to start the conversation
            </p>
          </div>
        ) : (
          <div>
            {loadingMoreMessages && (
              <div className="text-center py-2 text-dark/60 dark:text-light/60">
                <p>Loading older messages...</p>
              </div>
            )}

            <button
              onClick={loadMoreMessages}
              className="w-full py-2 text-primary hover:underline"
            >
              Load older messages
            </button>

            {Object.entries(groupedMessages).map(([date, dateMessages]) => (
              <div key={date}>
                <div className="flex justify-center my-4">
                  <div className="px-3 py-1 rounded-full bg-dark/10 dark:bg-light/10 text-sm">
                    {date}
                  </div>
                </div>

                {dateMessages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    isOwnMessage={message.sender_id === currentUser.id}
                    senderProfile={
                      message.sender_id === currentUser.id
                        ? currentUserProfile
                        : conversation.participants.find(
                            (p) => p.id === message.sender_id,
                          )
                    }
                    showSender={conversation.is_group}
                    onDelete={() => handleDeleteMessage(message.id)}
                    onReport={() => setReportingMessage(message)}
                    reactions={reactionsMap[message.id] || []}
                    onToggleReaction={(emoji) => handleToggleReaction(message.id, emoji)}
                  />
                ))}
              </div>
            ))}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      <ReportMessageDialog
        key={reportingMessage?.id ?? "none"}
        message={reportingMessage}
        senderName={
          conversation.participants.find(
            (p) => p.id === reportingMessage?.sender_id,
          )?.username
        }
        onClose={() => setReportingMessage(null)}
      />

      {crisis && (
        <CrisisResources
          sent={crisis === "sent"}
          onDismiss={() => setCrisis(null)}
        />
      )}

      {/* Input */}
      <div className="border-t border-dark/10 dark:border-light/10 p-2">
        <MessageInput
          onSendMessage={handleSendMessage}
          conversationId={conversation.id}
          currentUser={currentUser}
        />
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  isOwnMessage,
  senderProfile,
  showSender,
  onDelete,
  onReport,
  reactions,
  onToggleReaction,
}: {
  message: MessageType;
  isOwnMessage: boolean;
  senderProfile: UserType | undefined;
  showSender: boolean | null;
  onDelete: () => void;
  onReport: () => void;
  reactions: ReactionInfo[];
  onToggleReaction: (emoji: string) => void;
}) {
  const [showOptions, setShowOptions] = useState(false);
  const longPressTimer = useRef<number | null>(null);

  // Long-press (touch) opens the same actions the hover shows on desktop.
  const startLongPress = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      setShowOptions(true);
      longPressTimer.current = null;
    }, 500);
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  useEffect(() => cancelLongPress, []);

  const messageTime = formatMessageTime(new Date(message.created_at));

  // Handle message content based on message type
  const renderMessageContent = () => {
    if (message.is_deleted) {
      return (
        <div className="italic text-dark/60 dark:text-light/60">
          This message was deleted
        </div>
      );
    }

    switch (message.message_type) {
      case "text":
        return <div>{message.content}</div>;

      case "image":
        return (
          <div className="max-w-[240px]">
            <Image
              src={message.media_url || ""}
              alt="Shared image"
              width={240}
              height={300}
              className="rounded-lg max-h-[300px] object-contain"
              unoptimized
            />
            {message.content && <div className="mt-1">{message.content}</div>}
          </div>
        );

      case "gif":
        return (
          <div className="max-w-[240px]">
            <Image
              src={message.media_url || ""}
              alt="GIF"
              width={240}
              height={200}
              className="rounded-lg max-h-[200px] object-contain"
              unoptimized
            />
            {message.content && <div className="mt-1">{message.content}</div>}
          </div>
        );

      case "voice":
        return (
          <div>
            <audio controls className="max-w-[240px]">
              <source src={message.media_url || ""} type="audio/mpeg" />
              Your browser does not support the audio element.
            </audio>
            {message.content && <div className="mt-1">{message.content}</div>}
          </div>
        );

      default:
        return <div>{message.content}</div>;
    }
  };

  return (
    <div
      className={`mb-3 flex ${isOwnMessage ? "justify-end" : "justify-start"}`}
      onMouseEnter={() => setShowOptions(true)}
      onMouseLeave={() => setShowOptions(false)}
      onPointerDown={startLongPress}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onPointerMove={cancelLongPress}
      onContextMenu={(e) => {
        if (message.is_deleted) return;
        e.preventDefault();
        setShowOptions(true);
      }}
    >
      <div
        className={`flex ${
          isOwnMessage ? "flex-row-reverse" : "flex-row"
        } items-end max-w-[80%]`}
      >
        {!isOwnMessage && (
          <div className="mx-2 flex-shrink-0">
            <UserAvatar
              username={senderProfile?.username || "Unknown"}
              avatar_url={senderProfile?.avatar_url || ""}
              avatarSize="w-8 h-8"
              textSize="text-xs"
            />
          </div>
        )}

        <div className="flex flex-col">
          <div
            className={`rounded-2xl px-3 py-2 ${
              isOwnMessage
                ? "bg-primary text-white rounded-br-none"
                : "bg-dark/10 dark:bg-light/10 rounded-bl-none"
            } relative`}
          >
            {showSender && !isOwnMessage && senderProfile && (
              <div className="text-xs font-semibold mb-1">
                {senderProfile.username}
              </div>
            )}

            {renderMessageContent()}

            {!message.is_deleted && (
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                className={`absolute top-1 ${
                  isOwnMessage ? "-left-7" : "-right-7"
                } p-1 rounded-full text-dark/40 dark:text-light/40 hover:bg-dark/10 dark:hover:bg-light/10`}
                aria-label="Message options"
                title="Message options"
              >
                <IconDotsVertical size={14} />
              </button>
            )}

            <div
              className={`text-xs ${
                isOwnMessage ? "text-white/80" : "text-dark/60 dark:text-light/60"
              } mt-1 text-right`}
            >
              {messageTime}
            </div>

            {/* Action buttons on hover */}
            {showOptions && !message.is_deleted && (
              <div className={`absolute -top-7 ${isOwnMessage ? "right-0" : "left-0"} flex gap-1`}>
                {isOwnMessage ? (
                  <button
                    onClick={onDelete}
                    className="px-2 py-0.5 bg-red-500 text-white text-xs rounded"
                  >
                    Delete
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setShowOptions(false);
                      onReport();
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 bg-white dark:bg-dark text-red-600 dark:text-red-400 text-xs rounded shadow"
                    title="Report message"
                  >
                    <IconFlag size={12} />
                    Report
                  </button>
                )}
                <div className="flex gap-0.5 bg-white dark:bg-dark rounded-full shadow px-1 py-0.5">
                  {PRESET_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => onToggleReaction(emoji)}
                      className="text-sm hover:scale-125 transition-transform px-0.5"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Reaction pills */}
          {reactions.length > 0 && (
            <div className={`flex flex-wrap gap-1 mt-1 ${isOwnMessage ? "justify-end" : "justify-start"}`}>
              {reactions.map((r) => (
                <button
                  key={r.emoji}
                  onClick={() => onToggleReaction(r.emoji)}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs border transition-colors ${
                    r.userReacted
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-dark/20 dark:border-light/20 hover:bg-dark/5 dark:hover:bg-light/5"
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span>{r.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
