"use client";

import * as React from "react";
import Link from "next/link";
import { IconAlertCircle, IconCheck, IconCircleCheck, IconLoader2, IconLock } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { updateProfileSetup } from "@/app/(standalone)/profile/setup/actions";
import { MAX_DISPLAY_NAME_LENGTH } from "@ostracon/shared/display-name";
import { usernameFormatProblem, usernameMessage, type UsernameState } from "@ostracon/shared/usernames";
import { MIN_AGE } from "@ostracon/shared/age";
import { loadFresh } from "@/lib/accounts/switching";

const MAX_BIO = 200;

/** Setup.dc.html: 13px pencil labels over 50px fields with 14px corners. */
const labelClass = "flex flex-col gap-1.5 text-ui-sm text-pencil";
const field = "h-[50px] rounded-field-lg text-[1rem]";

/** Today as YYYY-MM-DD in the browser's time zone (the date field's max). */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Profile setup (Setup.dc.html): username with live availability, display
 * name, private date of birth, bio, and the one tick for "21 or older" and
 * the Terms and Privacy Policy (recorded as acceptance of the current
 * versions). Continue sits in a bar at the foot of the screen on phones and
 * stays off until the username is free and the box is ticked.
 */
export default function ProfileSetupForm() {
  const [username, setUsername] = React.useState("");
  // The server's answer for a name; the shown state is derived from it.
  const [remote, setRemote] = React.useState<{ name: string; state: UsernameState } | null>(null);
  const [displayName, setDisplayName] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [bio, setBio] = React.useState("");
  const [accepted, setAccepted] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Live availability: 400ms after typing stops; older answers are dropped.
  const localState: UsernameState | null = !username
    ? "empty"
    : usernameFormatProblem(username)
      ? "invalid"
      : null;
  const state: UsernameState = localState ?? (remote?.name === username ? remote.state : "checking");

  React.useEffect(() => {
    if (!username || usernameFormatProblem(username)) return;
    const controller = new AbortController();
    const answer = (next: UsernameState) => setRemote({ name: username, state: next });
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/check-username?username=${encodeURIComponent(username)}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as { available?: boolean; reason?: string };
        if (data.available) answer("available");
        else if (data.reason === "reserved") answer("reserved");
        else if (data.reason === "invalid") answer("invalid");
        else if (data.reason === "taken") answer("taken");
        else answer("error");
      } catch (e) {
        if ((e as Error).name !== "AbortError") answer("error");
      }
    }, 400);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [username]);

  const usernameOk = state === "available" || state === "error";
  const canSubmit = usernameOk && !!dateOfBirth && accepted && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const result = await updateProfileSetup({
        username,
        displayName: displayName.trim() || undefined,
        dateOfBirth,
        bio: bio.trim() || undefined,
        acceptedTerms: accepted,
      });
      // Success redirects (the action throws NEXT_REDIRECT through to Next).
      if (result?.underAge) {
        loadFresh("/age-restricted");
        return;
      }
      if (result && !result.success) setError(result.error);
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setSaving(false);
  };

  const usernameTone =
    state === "available"
      ? "text-moss-ink"
      : state === "taken" || state === "reserved" || state === "invalid"
        ? "text-destructive"
        : "text-pencil";

  return (
    <form onSubmit={submit} className="flex flex-col" noValidate>
      <div className="flex flex-col gap-4">
        {/* Username */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="setup-username" className={labelClass}>
            Username
          </label>
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[1rem] text-pencil">
              @
            </span>
            <Input
              id="setup-username"
              value={username}
              onChange={(e) => setUsername(e.target.value.trim())}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={30}
              required
              className={cn(field, "pl-8 pr-11")}
              invalid={state === "taken" || state === "reserved" || state === "invalid"}
              aria-describedby="setup-username-status"
            />
            <span className="absolute inset-y-0 right-3.5 flex items-center" aria-hidden="true">
              {state === "checking" && <IconLoader2 size={20} className="animate-spin text-pencil" />}
              {state === "available" && <IconCircleCheck size={20} className="text-moss-ink" />}
              {(state === "taken" || state === "reserved" || state === "invalid") && (
                <IconAlertCircle size={20} className="text-destructive" />
              )}
            </span>
          </div>
          <p id="setup-username-status" aria-live="polite" className={cn("text-ui-xs", usernameTone)}>
            {usernameMessage(state, username)}
          </p>
        </div>

        {/* Display name */}
        <label htmlFor="setup-display-name" className={labelClass}>
          <span>
            Display name <span className="text-ui-xs">(optional, up to {MAX_DISPLAY_NAME_LENGTH} characters)</span>
          </span>
          <Input
            id="setup-display-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            autoComplete="nickname"
            placeholder="Sal Marin"
            aria-describedby="setup-display-name-hint"
            className={field}
          />
          <span id="setup-display-name-hint" className="text-ui-xs">
            Shown next to your @handle; never on anonymous posts.
          </span>
        </label>

        {/* Date of birth */}
        <label htmlFor="setup-dob" className={labelClass}>
          <span>
            Date of birth <span className="text-ui-xs">(private, can&apos;t be changed later)</span>
          </span>
          <Input
            id="setup-dob"
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            min="1900-01-01"
            max={today()}
            required
            autoComplete="bday"
            aria-describedby="setup-dob-hint"
            className={field}
          />
          <span id="setup-dob-hint" className="flex items-start gap-1.5 text-ui-xs">
            <IconLock size={14} className="mt-px shrink-0" aria-hidden="true" />
            Never on your profile. Only you and Ostracon staff can see it.
          </span>
        </label>

        {/* Bio */}
        <label htmlFor="setup-bio" className={labelClass}>
          <span>
            Bio <span className="text-ui-xs">(optional)</span>
          </span>
          <Textarea
            id="setup-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value.slice(0, MAX_BIO))}
            rows={2}
            maxLength={MAX_BIO}
            placeholder="A line about you"
            aria-describedby="setup-bio-count"
            className="min-h-0 resize-none rounded-field-lg text-[1rem]"
          />
          <span id="setup-bio-count" className="self-end text-ui-xs tabular-nums">
            {bio.length}/{MAX_BIO}
          </span>
        </label>

        {/* 21+ and the Terms, one tick */}
        <label htmlFor="setup-accept" className="flex cursor-pointer items-start gap-3 py-1 text-ui leading-[1.45] text-ink">
          <input
            id="setup-accept"
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            required
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              "grid size-[26px] shrink-0 place-items-center rounded-lg border transition-colors duration-160 ease-out peer-focus-visible:ring-2 peer-focus-visible:ring-coral/50 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-paper",
              accepted ? "border-coral bg-coral text-on-coral" : "border-rule-strong bg-sheet",
            )}
          >
            {accepted && <IconCheck size={16} stroke={2.5} />}
          </span>
          <span>
            I&apos;m {MIN_AGE} or older and I accept the{" "}
            <Link href="/terms-of-service" target="_blank" className="text-coral-ink underline underline-offset-2">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy-policy" target="_blank" className="text-coral-ink underline underline-offset-2">
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        {error && (
          <p role="alert" className="text-ui text-destructive">
            {error}
          </p>
        )}
      </div>

      {/* Continue stays in reach at the foot of the screen. */}
      <div data-keyboard-dock className="sticky bottom-0 -mx-gutter mt-6 border-t border-rule bg-sheet px-gutter pb-[calc(1.625rem+env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0">
        <Button
          type="submit"
          size="lg"
          block
          loading={saving}
          disabled={!canSubmit}
          className="text-[1rem] disabled:bg-sand disabled:text-pencil disabled:opacity-100"
        >
          {saving ? "Setting up…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}
