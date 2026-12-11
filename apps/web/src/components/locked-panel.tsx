"use client";

import * as React from "react";
import { IconBackspace } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import SignOutButton from "@/components/auth/sign-out-button";
import { SystemHeading } from "@/components/system/system-page";
import { KEYPAD, PIN_LENGTH, pressKey, wrongPinMessage } from "@/lib/pin-pad";
import { loadFresh } from "@/lib/accounts/switching";
import { LOCK } from "@ostracon/shared/account-copy";

/**
 * The PIN lock screen (System.dc.html): "Welcome back.", four dots and a
 * keypad. Typing digits on a keyboard works too (Backspace deletes, Escape
 * clears). The fourth digit submits. After too many wrong tries it stays
 * locked; "Forgot PIN? Sign in again" signs out of this account only.
 */
export default function LockedPanel() {
  const [pin, setPin] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [blocked, setBlocked] = React.useState(false);
  // The PIN as typed so far, read synchronously by key presses.
  const pinRef = React.useRef("");
  const updatePin = (next: string) => {
    pinRef.current = next;
    setPin(next);
  };

  const submit = React.useCallback(async (value: string) => {
    setChecking(true);
    setError(null);
    try {
      const response = await fetch("/api/pin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: value }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        redirectUrl?: string;
        remainingAttempts?: number;
        error?: string;
      };
      if (response.ok) {
        // A full load: the app opens fresh behind the lock.
        loadFresh(data.redirectUrl || "/explore");
        return;
      }
      if (response.status === 429 && data.remainingAttempts === 0) setBlocked(true);
      setError(
        response.status === 401 || data.remainingAttempts !== undefined
          ? wrongPinMessage(data.remainingAttempts)
          : data.error || "Something went wrong. Please try again.",
      );
    } catch {
      setError("Something went wrong. Please try again.");
    }
    updatePin("");
    setChecking(false);
  }, []);

  const press = React.useCallback(
    (key: string) => {
      if (checking || blocked) return;
      const current = pinRef.current;
      const next = pressKey(current, key);
      if (next === current) return;
      updatePin(next);
      if (/^\d$/.test(key)) setError(null);
      if (next.length === PIN_LENGTH) submit(next);
    },
    [checking, blocked, submit],
  );

  // Keyboard: digits, Backspace, Escape.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key) || e.key === "Backspace" || e.key === "Escape") {
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea")) return;
        e.preventDefault();
        press(e.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const key =
    "press grid h-[60px] place-items-center rounded-card border border-rule bg-sheet font-sans text-[1.375rem] font-medium text-ink hover:bg-sand disabled:opacity-50";

  return (
    <div className="flex w-full max-w-[22rem] flex-col gap-4">
      <SystemHeading title={LOCK.title}>
        <p>{LOCK.intro}</p>
      </SystemHeading>

      <div role="img" aria-label={`PIN entered: ${pin.length} of ${PIN_LENGTH}`} className="flex gap-3.5 py-1.5">
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={cn(
              "size-4 rounded-full border-[1.5px] transition-colors duration-160 ease-out",
              i < pin.length ? "border-ink bg-ink" : "border-rule-strong bg-transparent",
              error && "border-destructive",
            )}
          />
        ))}
      </div>

      <p role="alert" aria-live="assertive" className="-my-2 min-h-[1.25rem] text-ui text-destructive">
        {error}
      </p>

      <div role="group" aria-label="Keypad" className="grid grid-cols-3 gap-2.5">
        {KEYPAD.flat().map((k, i) =>
          k === "" ? (
            <span key={i} aria-hidden="true" />
          ) : k === "back" ? (
            <button
              key={i}
              type="button"
              onClick={() => press("back")}
              disabled={checking || blocked || pin.length === 0}
              aria-label="Delete"
              className={key}
            >
              <IconBackspace size={24} aria-hidden="true" />
            </button>
          ) : (
            <button key={i} type="button" onClick={() => press(k)} disabled={checking || blocked} className={key}>
              {k}
            </button>
          ),
        )}
      </div>

      <SignOutButton
        variant="ghost"
        size="sm"
        icon={false}
        label={LOCK.forgot}
        className="h-11 self-start px-0 text-ui text-coral-ink hover:bg-transparent hover:underline"
      />
    </div>
  );
}
