"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { User } from "@supabase/supabase-js";
import {
  IconGif,
  IconInfoCircle,
  IconMicrophone,
  IconPhoto,
  IconPlayerStopFilled,
  IconPlus,
  IconX,
} from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { SendButton } from "@/components/ui/send-button";
import { uploadFile } from "@/utils/upload";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import GifPicker from "@/components/messages/gif-picker";
import { MAX_MESSAGE_LENGTH } from "@ostracon/shared/message-rules";
import { messageAsLabel } from "@ostracon/shared/posting-as";
import { useCurrentAccount } from "@/components/account/current-account";
import { MAX_ALT_TEXT_LENGTH } from "@ostracon/shared/uploads";
import { INBOX_WORDS } from "@ostracon/shared/inbox";

type MessageInputProps = {
  /** Rejects with an Error whose message is shown to the user. */
  onSendMessage: (
    content: string | null,
    messageType: string,
    mediaUrl?: string | null,
    mediaAlt?: string | null,
  ) => Promise<void>;
  conversationId: string;
  currentUser: User;
  /** Who you're messaging as (DESIGN.md "Who am I posting as"). */
  username: string;
  avatarUrl: string | null;
};

/**
 * The message box (Conversation.dc.html): your avatar, "+" for a GIF, a
 * photo or a voice message, the text box ("Message as @handle") and Send.
 * When a message isn't sent (a blocked message, a failed upload) the reason
 * shows above the box and the text stays, so nothing is lost.
 */
export default function MessageInput({ onSendMessage, username, avatarUrl }: MessageInputProps) {
  const [message, setMessage] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [attachment, setAttachment] = useState<{ url: string; type: "image" | "gif" | "voice" } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A photo's description for people who can't see it (F.23).
  const [alt, setAlt] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Always the active account (multiple accounts: switching reloads).
  const { account } = useCurrentAccount();
  const asName = account?.username ?? username;
  const asAvatar = account ? account.avatarUrl : avatarUrl;
  const label = messageAsLabel(asName);

  // The box grows with the text, up to about five lines.
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [message]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    },
    [],
  );

  const canSend = (message.trim() !== "" || !!attachment) && !isRecording && !isUploading && !isSending;

  const handleSend = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    setIsSending(true);
    setNotice(null);
    try {
      if (attachment)
        await onSendMessage(
          message.trim() || null,
          attachment.type,
          attachment.url,
          attachment.type === "image" ? alt.trim() || null : null,
        );
      else await onSendMessage(message.trim(), "text");
      setMessage("");
      setAttachment(null);
      setAlt("");
    } catch (error) {
      // Keep the text and attachment so they can change it and retry.
      setNotice(error instanceof Error && error.message ? error.message : "Your message wasn't sent. Try again.");
    } finally {
      setIsSending(false);
      textRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("That isn't a photo. Choose an image file.");
      return;
    }
    setIsUploading(true);
    setNotice(null);
    try {
      const { url } = await uploadFile(file, "message-image");
      setAttachment({ url, type: "image" });
    } catch (error) {
      // Photos are checked before they're stored; say why one was refused.
      setNotice(error instanceof Error && error.message ? error.message : "That photo couldn't be uploaded.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const startRecording = async () => {
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        setRecordingTime(0);
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        setIsUploading(true);
        try {
          const blob = new Blob(chunksRef.current, { type: "audio/mpeg" });
          const { url } = await uploadFile(new File([blob], "voice.mp3", { type: "audio/mpeg" }), "voice");
          setAttachment({ url, type: "voice" });
        } catch (error) {
          setNotice(error instanceof Error && error.message ? error.message : "Your voice message couldn't be uploaded. Try again.");
        } finally {
          setIsUploading(false);
        }
      };
      recorder.start();
      setIsRecording(true);
      timerRef.current = window.setInterval(() => setRecordingTime((t) => t + 1), 1000);
    } catch {
      setNotice("Ostracon can't use your microphone. Check your browser's permissions.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  };

  const clock = `${Math.floor(recordingTime / 60)}:${(recordingTime % 60).toString().padStart(2, "0")}`;

  return (
    <div className="shrink-0 border-t border-rule bg-sheet px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
      {notice && (
        <div role="alert" className="mb-2 flex items-start gap-2.5 rounded-card border border-rule bg-paper p-3 text-ui leading-relaxed">
          <IconInfoCircle size={20} className="mt-px shrink-0 text-coral-ink" aria-hidden="true" />
          <p className="flex-1">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="press -m-2 grid size-11 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink"
          >
            <IconX size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {showGifPicker && (
        <div className="mb-2">
          <GifPicker
            onSelect={(url) => {
              setAttachment({ url, type: "gif" });
              setShowGifPicker(false);
            }}
            onClose={() => setShowGifPicker(false)}
          />
        </div>
      )}

      {attachment && (
        <div className="relative mb-2 ml-11 inline-flex">
          {attachment.type === "voice" ? (
            <audio controls className="max-w-[260px]" aria-label="Your voice message">
              <source src={attachment.url} type="audio/mpeg" />
            </audio>
          ) : (
            <Image
              src={attachment.url}
              alt={attachment.type === "gif" ? "GIF to send" : "Photo to send"}
              width={200}
              height={160}
              className="max-h-[160px] w-auto rounded-[12px] border border-rule"
              unoptimized
            />
          )}
          <button
            type="button"
            onClick={() => {
              setAttachment(null);
              setAlt("");
            }}
            aria-label="Remove attachment"
            className="press absolute -right-3 -top-3 grid size-9 place-items-center rounded-full border border-rule bg-sheet text-ink shadow-pressed hover:bg-sand"
          >
            <IconX size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {attachment?.type === "image" && (
        <label className="mb-2 ml-11 flex flex-col gap-1">
          <span className="text-ui-xs text-pencil">{INBOX_WORDS.altTextLabel}</span>
          <input
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            maxLength={MAX_ALT_TEXT_LENGTH}
            placeholder={INBOX_WORDS.altTextPlaceholder}
            className="h-10 rounded-[10px] border border-rule-strong bg-paper px-3 text-ui text-ink placeholder:text-pencil/80 focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
          />
        </label>
      )}

      {isRecording && (
        <div className="mb-2 flex items-center gap-3 rounded-card border border-rule bg-paper py-1 pl-3 pr-1" role="status">
          <span className="size-2.5 rounded-full bg-coral motion-safe:animate-pulse" aria-hidden="true" />
          <span className="flex-1 text-ui tabular-nums">Recording · {clock}</span>
          <Button variant="secondary" size="sm" onClick={stopRecording}>
            <IconPlayerStopFilled aria-hidden="true" />
            Stop
          </Button>
        </div>
      )}

      <form aria-label="Write a message" onSubmit={handleSend} className="flex items-end gap-2">
        <span title={`Messaging as @${asName}`} className="mb-1 shrink-0">
          <Avatar src={asAvatar} name={asName} className="size-9" />
        </span>

        <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" tabIndex={-1} />
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label="Add a photo, GIF or voice message"
              disabled={isRecording || isUploading}
              className="press grid h-11 w-10 shrink-0 place-items-center rounded-full text-pencil hover:bg-sand hover:text-ink disabled:opacity-50 data-[state=open]:bg-sand"
            >
              <IconPlus size={22} aria-hidden="true" />
            </button>
          </MenuTrigger>
          <MenuContent align="start" side="top">
            <MenuItem icon={<IconPhoto />} onSelect={() => fileInputRef.current?.click()}>
              Photo
            </MenuItem>
            <MenuItem icon={<IconGif />} onSelect={() => setShowGifPicker(true)}>
              GIF
            </MenuItem>
            <MenuItem icon={<IconMicrophone />} onSelect={startRecording}>
              Voice message
            </MenuItem>
          </MenuContent>
        </Menu>

        <label className="flex min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <textarea
            ref={textRef}
            value={message}
            maxLength={MAX_MESSAGE_LENGTH}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isRecording ? "Recording…" : isUploading ? "Uploading…" : label}
            disabled={isRecording}
            rows={1}
            className={cn(
              "min-h-11 w-full resize-none rounded-[22px] border border-rule-strong bg-paper px-3.5 py-[11px] text-ui-lg leading-[1.4] text-ink placeholder:text-pencil",
              "focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-coral-ink disabled:opacity-60",
            )}
          />
        </label>

        <SendButton aria-label={label.startsWith("Message as") ? label.replace(/^Message as/, "Send as") : "Send"} title={label} disabled={!canSend} loading={isSending || isUploading} />
      </form>
    </div>
  );
}
