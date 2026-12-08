"use client";

import * as React from "react";
import Link from "next/link";
import { IconAlertCircle, IconCircleCheck, IconLoader2, IconLock } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfileSetup } from "@/app/(standalone)/profile/setup/actions";
import { MAX_DISPLAY_NAME_LENGTH } from "@/lib/display-name";
import { usernameFormatProblem, usernameMessage, type UsernameState } from "@/lib/usernames";
import { MIN_AGE } from "@/utils/age";
import { loadFresh } from "@/lib/accounts/switching";

const MAX_BIO = 200;

/** Today as YYYY-MM-DD in the browser's time zone (the date field's max). */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Profile setup (Setup): username with live availability, display name,
 * private date of birth, bio, and the one tick for "21 or older" and the
 * Terms and Privacy Policy (recorded as acceptance of the current versions).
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
      ? "text-ink"
      : state === "taken" || state === "reserved" || state === "invalid"
        ? "text-destructive"
        : "text-pencil";

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {/* Username */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="setup-username">Username</Label>
        <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ui-lg text-pencil">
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
            className="pl-8 pr-11"
            invalid={state === "taken" || state === "reserved" || state === "invalid"}
            aria-describedby="setup-username-status"
          />
          <span className="absolute inset-y-0 right-3.5 flex items-center" aria-hidden="true">
            {state === "checking" && <IconLoader2 size={20} className="animate-spin text-pencil" />}
            {state === "available" && <IconCircleCheck size={20} className="text-coral-ink" />}
            {(state === "taken" || state === "reserved" || state === "invalid") && (
              <IconAlertCircle size={20} className="text-destructive" />
            )}
          </span>
        </div>
        <p id="setup-username-status" aria-live="polite" className={cn("text-ui-sm", usernameTone)}>
          {usernameMessage(state, username)}
        </p>
      </div>

      {/* Display name */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="setup-display-name" hint={`Optional. Shown next to your @handle; never on anonymous posts.`}>
          Display name
        </Label>
        <Input
          id="setup-display-name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          autoComplete="nickname"
        />
      </div>

      {/* Date of birth */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="setup-dob">Date of birth</Label>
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
        />
        <p id="setup-dob-hint" className="flex items-start gap-1.5 text-ui-sm text-pencil">
          <IconLock size={16} className="mt-px shrink-0" aria-hidden="true" />
          Private: never on your profile. Only you and Ostracon staff can see it, and it can&apos;t be changed later.
        </p>
      </div>

      {/* Bio */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="setup-bio" hint="Optional. A line or two about you.">
          Bio
        </Label>
        <Textarea
          id="setup-bio"
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, MAX_BIO))}
          rows={3}
          maxLength={MAX_BIO}
          aria-describedby="setup-bio-count"
        />
        <p id="setup-bio-count" className="self-end text-ui-xs tabular-nums text-pencil">
          {bio.length}/{MAX_BIO}
        </p>
      </div>

      {/* 21+ and the Terms, one tick */}
      <label
        htmlFor="setup-accept"
        className={cn(
          "flex cursor-pointer items-start gap-3 rounded-card border px-4 py-3.5 transition-colors duration-160 ease-out",
          accepted ? "border-coral/70 bg-coral-tint" : "border-rule-strong bg-paper hover:bg-sand/60",
        )}
      >
        <input
          id="setup-accept"
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          required
          className="mt-0.5 size-5 shrink-0 accent-[rgb(var(--coral-ink))]"
        />
        <span className="text-ui-lg leading-snug">
          I&apos;m {MIN_AGE} or older, and I accept the{" "}
          <Link href="/terms-of-service" target="_blank" className="text-coral-ink underline underline-offset-2">
            Terms of Service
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

      <Button type="submit" size="lg" block loading={saving} disabled={!canSubmit}>
        {saving ? "Setting up…" : "Start writing"}
      </Button>
    </form>
  );
}
