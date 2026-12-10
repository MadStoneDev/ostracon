"use client";

import React, { Dispatch, SetStateAction, useState } from "react";
import { useRouter } from "next/navigation";

import { addComment } from "@/utils/supabase/comment-actions";
import { plainTextToHtml } from "@ostracon/shared/plain-text";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/input";
import { SendButton } from "@/components/ui/send-button";
import { Avatar } from "@/components/ui/avatar";
import HtmlContent from "@/components/feed/html-content-renderer";
import { useMentionField } from "@/components/feed/mention-suggestions";
import { replyAsLabel, useCurrentAccount } from "@/components/account/current-account";

/**
 * Quick reply from a feed card: a sheet with the post's opening lines and a
 * box that says who you're replying as. After sending it opens the post
 * (with the crisis panel if the reply needs it).
 */
export default function SinglePostReply({
  startReply,
  setStartReply,
  postId,
  content,
  onCommentAdded,
}: {
  startReply: boolean;
  setStartReply: Dispatch<SetStateAction<boolean>>;
  postId: string;
  content: string;
  onCommentAdded?: () => void;
}) {
  const router = useRouter();
  const { account } = useCurrentAccount();
  const [text, setText] = useState("");
  const mention = useMentionField<HTMLTextAreaElement>(text, setText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = replyAsLabel(account?.username);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() || loading) return;
    if (!account) {
      router.push("/auth");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("postId", postId);
      formData.append("content", plainTextToHtml(text));
      const result = await addComment(formData);
      if (!result.success) throw new Error(result.error || "Couldn't send your reply");

      onCommentAdded?.();
      setText("");
      setStartReply(false);
      // Self-harm language: the comment is up; the post page shows the
      // author the crisis panel.
      router.push(`/post/${postId}${result.showCrisisResources ? "?care=comment" : ""}#comments`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send your reply");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet open={startReply} onOpenChange={setStartReply}>
      <SheetContent title="Reply" description={account ? `You're replying as @${account.username}` : undefined}>
        <div className="mb-4 rounded-field border border-rule bg-paper p-3 font-reading text-body-sm text-pencil">
          <HtmlContent
            postId={postId}
            content={content}
            truncate
            isExpanded={false}
            maxLines={3}
            showExpandButton={false}
          />
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Write a comment">
          <div className="flex items-start gap-3">
            {account && <Avatar src={account.avatarUrl} name={account.username} size="md" className="mt-1" />}
            <label className="relative flex-1">
              <span className="sr-only">Comment</span>
              <Textarea
                {...mention.fieldProps}
                onKeyDown={(e) => void mention.onKeyDown(e)}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={label}
                rows={4}
                autoFocus
                invalid={!!error}
              />
              {mention.list}
            </label>
          </div>
          {error && (
            <p role="alert" className="text-ui text-destructive">
              {error}
            </p>
          )}
          <SendButton
            className="self-end"
            loading={loading}
            disabled={!text.trim()}
            aria-label={account ? `Send reply as @${account.username}` : "Send reply"}
          />
        </form>
      </SheetContent>
    </Sheet>
  );
}
