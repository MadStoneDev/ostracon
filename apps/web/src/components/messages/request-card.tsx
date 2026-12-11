"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { IconBan, IconFlag, IconMessageReport } from "@tabler/icons-react";

import {
  acceptMessageRequest,
  declineMessageRequest,
} from "@/actions/conversation-actions";
import { blockUser } from "@/actions/block-actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import ReportButton from "@/components/report-button";
import ReportMessageDialog from "@/components/messages/report-message-dialog";
import { toast } from "@/hooks/use-toast";
import { INBOX_WORDS, blockConfirm, declineConfirm, messagePreview, personName, requestKindLine } from "@ostracon/shared/inbox";
import type { InboxRequest } from "@/lib/server/inbox";

/**
 * A message request or group invite (Inbox.dc.html): who it's from, what
 * kind ("Group invite from Sal · 4 people"), the message, then Accept,
 * Decline and a report-or-block menu. Accepting opens the conversation.
 */
export default function RequestCard({
  request,
  currentUser,
  onResolved,
  afterDecline,
}: {
  request: InboxRequest;
  currentUser: User;
  onResolved?: (id: string) => void;
  /** After Decline or Block (the request is gone): defaults to refreshing in place. */
  afterDecline?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reportPerson, setReportPerson] = useState(false);
  const [reportMessage, setReportMessage] = useState(false);

  const from = request.from;
  const handle = from ? personName(from) : "them";
  const isGroup = !!request.group;
  const title = isGroup ? request.group?.title?.trim() || "Group chat" : personName(from);

  const fail = (error?: string): void => {
    toast({ title: error || "Something went wrong. Try again.", variant: "destructive" });
  };

  const accept = () =>
    start(async () => {
      const res = await acceptMessageRequest(request.id);
      if (!res.success) return fail(res.error);
      onResolved?.(request.id);
      router.push(`/messages/${request.id}`);
      router.refresh();
    });

  const decline = () =>
    new Promise<void>((resolve) =>
      start(async () => {
        const res = await declineMessageRequest(request.id);
        resolve();
        if (!res.success) return fail(res.error);
        onResolved?.(request.id);
        toast({ title: isGroup ? "Invite declined" : "Request declined" });
        if (afterDecline) afterDecline();
        else router.refresh();
      }),
    );

  // Block them, and the request goes with it.
  const block = () =>
    new Promise<void>((resolve) =>
      start(async () => {
        if (!from) return resolve();
        const res = await blockUser(from.id);
        if (!res.success) {
          resolve();
          return fail(res.error);
        }
        await declineMessageRequest(request.id);
        resolve();
        onResolved?.(request.id);
        toast({ title: `Blocked ${handle}` });
        if (afterDecline) afterDecline();
        else router.refresh();
      }),
    );

  return (
    <Card as="li" flat padding="sm" className="flex list-none flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <Avatar src={isGroup ? null : from?.avatar_url} name={isGroup ? title : from?.username || "?"} size="md" />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-ui-lg font-semibold">{title}</span>
          <span className="truncate text-ui-xs text-pencil">
            {isGroup
              ? requestKindLine({ inviter: from, memberCount: request.group!.memberCount })
              : INBOX_WORDS.messageRequest}
          </span>
        </div>
      </div>

      <p className="text-ui-lg leading-snug">
        {isGroup
          ? INBOX_WORDS.groupInviteBody
          : request.message
            ? messagePreview(request.message)
            : INBOX_WORDS.noMessageYet}
      </p>

      <div className="flex gap-2">
        <Button className="flex-1" onClick={accept} disabled={pending}>
          Accept
        </Button>
        <Button variant="secondary" className="flex-1" onClick={() => setConfirmDecline(true)} disabled={pending}>
          Decline
        </Button>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" size="icon" aria-label="Report or block" disabled={pending || !from}>
              <IconFlag aria-hidden="true" />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            {request.message && (
              <MenuItem icon={<IconMessageReport />} onSelect={() => setReportMessage(true)}>
                Report this message
              </MenuItem>
            )}
            <MenuItem icon={<IconFlag />} onSelect={() => setReportPerson(true)}>
              Report {handle}
            </MenuItem>
            <MenuItem icon={<IconBan />} danger onSelect={() => setConfirmBlock(true)}>
              Block {handle}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <ConfirmDialog
        open={confirmDecline}
        onOpenChange={setConfirmDecline}
        title={declineConfirm(isGroup, from?.username).title}
        description={declineConfirm(isGroup, from?.username).body}
        confirmLabel="Decline"
        onConfirm={decline}
        isLoading={pending}
      />
      <ConfirmDialog
        open={confirmBlock}
        onOpenChange={setConfirmBlock}
        title={blockConfirm(handle, true).title}
        description={blockConfirm(handle, true).body}
        confirmLabel="Block"
        variant="destructive"
        onConfirm={block}
        isLoading={pending}
      />
      {from && (
        <ReportButton
          type="profile"
          targetId={from.id}
          currentUser={currentUser}
          open={reportPerson}
          onOpenChange={setReportPerson}
          hideTrigger
        />
      )}
      {request.message && (
        <ReportMessageDialog
          message={reportMessage ? request.message : null}
          senderName={from ? personName(from) : undefined}
          onClose={() => setReportMessage(false)}
        />
      )}
    </Card>
  );
}
