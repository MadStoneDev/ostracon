"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconX } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { createConversation, inviteToGroupChat } from "@/actions/conversation-actions";
import { sendMessage } from "@/actions/message-actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SendButton } from "@/components/ui/send-button";
import CrisisResources from "@/components/crisis/crisis-resources";
import { useCurrentAccount } from "@/components/account/current-account";
import { toast } from "@/hooks/use-toast";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import { personName } from "@ostracon/shared/display-name";
import { INBOX_WORDS, NEW_MESSAGE_MAX_PEOPLE, addPeopleResult, addPeopleRoom, newMessageHeading, togglePick } from "@ostracon/shared/inbox";
import { MAX_MESSAGE_LENGTH } from "@ostracon/shared/message-rules";
import { ilikePattern, normaliseQuery } from "@ostracon/shared/search";

export type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null };

const PERSON = "id, username, display_name, avatar_url";

/**
 * New message (NewMessage.dc.html): a full-screen modal like Write (on
 * phones the TopBar and bottom nav step aside: src/lib/shell.ts). X, "New
 * message" (or "New group" with two or more people) and send; "To" with the
 * picked people as chips and a search; suggested people (who you follow);
 * a group name from two people; the first message at the bottom. The main
 * button opens it while you're in Messages.
 *
 * With `addTo` it is a group's "Add people" (F.26): the same picker, headed
 * "Add people", without the group name or first message; the people
 * already in the group (or invited) aren't offered, and send invites the
 * picked people, who join once they accept.
 */
export default function NewMessage({
  userId,
  suggested,
  initial = [],
  addTo,
}: {
  userId: string;
  suggested: Person[];
  initial?: Person[];
  /** Add people to this group: its id, and everyone in it or invited (you included). */
  addTo?: { conversationId: string; memberIds: string[] };
}) {
  const router = useRouter();
  const { account } = useCurrentAccount();
  const supabase = React.useMemo(() => createClient(), []);
  const [q, setQ] = React.useState("");
  const [found, setFound] = React.useState<Person[] | null>(null);
  const [picked, setPicked] = React.useState<Person[]>(initial);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // The first message had self-harm language: the help lines, then the chat.
  const [crisis, setCrisis] = React.useState<{ id: string; sent: boolean } | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const members = React.useMemo(() => new Set(addTo?.memberIds ?? []), [addTo]);
  const max = addTo ? addPeopleRoom(members.size) : NEW_MESSAGE_MAX_PEOPLE;

  React.useEffect(() => {
    const query = normaliseQuery(q).replace(/^@/, "");
    if (!query) {
      setFound(null);
      return;
    }
    const t = setTimeout(async () => {
      const pattern = ilikePattern(query);
      const { data } = await supabase
        .from("profiles")
        .select(PERSON)
        .or(`username.ilike.${pattern},display_name.ilike.${pattern}`)
        .neq("id", userId)
        .neq("id", ANONYMOUS_USER_ID)
        .order("username")
        .limit(20);
      setFound((data ?? []) as Person[]);
    }, 250);
    return () => clearTimeout(t);
  }, [q, supabase, userId]);

  const toggle = (p: Person) => {
    setError(null);
    setPicked((list) => togglePick(list, p, max));
  };

  const close = () => {
    if (window.history.length > 1) router.back();
    else router.replace("/messages");
  };

  // Add people: an invite each; say who couldn't be invited and why.
  const invite = async () => {
    if (!addTo || !picked.length || busy) return;
    setBusy(true);
    setError(null);
    const result = await inviteToGroupChat(
      addTo.conversationId,
      picked.map((p) => p.id),
    );
    setBusy(false);
    const invited = result.data?.invited ?? [];
    const refused = (result.data?.refused ?? []).map((r) => {
      const p = picked.find((x) => x.id === r.userId);
      return { name: p ? personName(p.display_name, p.username) : "Someone", error: r.error };
    });
    if (!invited.length) {
      setError(refused.length ? addPeopleResult(0, refused) : result.error || "Couldn't send the invites.");
      return;
    }
    toast({ title: addPeopleResult(invited.length, refused) });
    router.replace(`/messages/${addTo.conversationId}`);
    router.refresh();
  };

  const send = async () => {
    if (addTo) return invite();
    if (!picked.length || busy) return;
    setBusy(true);
    setError(null);
    const group = picked.length > 1;
    const made = await createConversation(
      picked.map((p) => p.id),
      group ? title.trim() || undefined : undefined,
      group,
    );
    if (!made.success || !made.data?.id) {
      setError(made.error || "Couldn't start that conversation.");
      setBusy(false);
      return;
    }
    const id = made.data.id;
    const first = text.trim();
    if (first) {
      const sent = await sendMessage(id, { content: first, messageType: "text" });
      if (sent.showCrisisResources) {
        setCrisis({ id, sent: sent.success });
        setBusy(false);
        return;
      }
      if (!sent.success) {
        // The conversation is there; the message wasn't sent. Say so there.
        setError(sent.error || "Your message wasn't sent.");
        setBusy(false);
        router.replace(`/messages/${id}`);
        return;
      }
    }
    router.replace(`/messages/${id}`);
    router.refresh();
  };

  const heading = addTo ? INBOX_WORDS.addPeople : newMessageHeading(picked.length);
  // Add people never offers someone already in the group or invited.
  const rows = (found ?? suggested).filter((p) => !members.has(p.id));
  const searching = found !== null;
  const ready = picked.length > 0;

  return (
    <section
      data-full-screen
      aria-labelledby="new-message-heading"
      className="-mx-gutter -mt-2 flex min-h-[100dvh] flex-1 flex-col bg-sheet md:-mx-6 lg:mx-0 lg:mt-0 lg:min-h-0"
    >
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-sand bg-sheet px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:pt-2.5">
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="press grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-sand"
        >
          <IconX size={22} aria-hidden="true" />
        </button>
        <h1 id="new-message-heading" className="text-[1rem] font-semibold">
          {heading}
        </h1>
        <SendButton
          type="button"
          onClick={send}
          disabled={!ready}
          loading={busy}
          aria-label={addTo ? INBOX_WORDS.addPeopleSend : picked.length > 1 ? "Start the group" : "Send"}
        />
      </header>

      {crisis ? (
        <div className="flex flex-col gap-4 p-gutter">
          <CrisisResources context="message" sent={crisis.sent} className="" />
          <Button variant="secondary" onClick={() => router.replace(`/messages/${crisis.id}`)}>
            Open the conversation
          </Button>
        </div>
      ) : (
        <>
          {/* To: the picked people as chips, then the search. */}
          <div
            className="flex min-h-14 flex-wrap items-center gap-2 border-b border-sand px-4 py-2.5"
            onClick={(e) => e.target === e.currentTarget && searchRef.current?.focus()}
          >
            <span className="text-ui text-pencil">To</span>
            {picked.map((p) => {
              const name = personName(p.display_name, p.username);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p)}
                  aria-label={`Remove ${name}`}
                  className="press inline-flex h-[34px] items-center gap-1.5 rounded-pill bg-coral-tint pl-1 pr-2 text-ui-sm font-medium text-ink"
                >
                  <Avatar src={p.avatar_url} name={p.username} size="xs" className="size-[26px]" />
                  {name}
                  <IconX size={14} aria-hidden="true" />
                </button>
              );
            })}
            <input
              ref={searchRef}
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus={!initial.length}
              autoComplete="off"
              placeholder="Search people"
              aria-label="Search people"
              className="h-9 min-w-[120px] flex-1 bg-transparent text-ui-lg text-ink outline-none placeholder:text-pencil"
            />
          </div>
          {!addTo && picked.length > 1 && (
            <label className="flex items-center gap-2.5 border-b border-sand px-4 py-2.5">
              <span className="text-ui text-pencil">Group name</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                placeholder="Optional"
                className="h-9 flex-1 bg-transparent text-ui-lg text-ink outline-none placeholder:text-pencil"
              />
            </label>
          )}
          {addTo && max === 0 && (
            <p role="status" className="px-4 pt-3 text-ui text-pencil">
              {INBOX_WORDS.addPeopleFull}
            </p>
          )}
          {error && (
            <p role="alert" className="px-4 pt-3 text-ui text-destructive">
              {error}
            </p>
          )}

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3 pt-2">
            {rows.length > 0 && (
              <span className="px-2 pb-1.5 pt-2.5 text-label uppercase text-pencil">
                {searching ? "People" : "Suggested"}
              </span>
            )}
            {searching && rows.length === 0 && <p className="px-2 py-2 text-ui text-pencil">No one by that name.</p>}
            {rows.map((p) => {
              const on = picked.some((x) => x.id === p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(p)}
                  className="press flex min-h-[58px] items-center gap-3 rounded-field px-2 text-left hover:bg-sand"
                >
                  <Avatar src={p.avatar_url} name={p.username} size="md" />
                  <span className="min-w-0 flex-1 truncate text-ui-lg font-medium">
                    {personName(p.display_name, p.username)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-[26px] shrink-0 place-items-center rounded-full",
                      on ? "bg-coral text-on-coral" : "border border-rule text-transparent",
                    )}
                  >
                    <IconCheck size={16} stroke={2} />
                  </span>
                </button>
              );
            })}
            <p className="px-2 pt-3 text-ui-xs leading-normal text-pencil">
              {addTo
                ? INBOX_WORDS.addPeopleNote
                : "People who don't follow you get it as a request. Pick more than one to start a group; each person accepts their own invite."}
            </p>
          </div>

          {/* The first message, at the bottom (not when adding people). */}
          {!addTo && (
          <form
            aria-label="First message"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            data-keyboard-dock
            className="sticky bottom-0 flex items-center gap-2.5 border-t border-rule bg-sheet px-3 pb-[max(1.125rem,env(safe-area-inset-bottom))] pt-2.5"
          >
            {account && (
              <span title={`Sending as @${account.username}`} className="shrink-0">
                <Avatar src={account.avatarUrl} name={account.username} size="sm" className="size-9" />
              </span>
            )}
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={account ? `Message as @${account.username}` : "Message"}
              aria-label={account ? `First message, as @${account.username}` : "First message"}
              className="h-11 min-w-0 flex-1 rounded-pill border border-rule-strong bg-sheet px-3.5 text-ui-lg text-ink outline-none placeholder:text-pencil focus:border-coral-ink focus:ring-2 focus:ring-coral/50"
            />
          </form>
          )}
        </>
      )}
    </section>
  );
}
