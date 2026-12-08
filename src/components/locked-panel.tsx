"use client";

import * as React from "react";
import { IconBackspace, IconLock } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import SignOutButton from "@/components/auth/sign-out-button";
import { KEYPAD, PIN_LENGTH, pressKey, wrongPinMessage } from "@/lib/pin-pad";
import { loadFresh } from "@/lib/accounts/switching";

/**
 * The PIN lock screen (System): four dots and a keypad. Typing digits on a
 * keyboard works too (Backspace deletes, Escape clears). The fourth digit
 * submits. After too many wrong tries it stays locked; "Forgot your PIN?"
 * signs out of this account only.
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

  return (
    <div className="mx-auto flex w-full max-w-[20rem] flex-col items-center gap-7 text-center">
      <div className="flex flex-col items-center gap-2">
        <span aria-hidden="true" className="mb-1 grid size-14 place-items-center rounded-full bg-sand">
          <IconLock size={26} />
        </span>
        <h1 className="font-reading text-h1 font-medium">Ostracon is locked</h1>
        <p className="text-ui-lg text-pencil">Enter your PIN to open it.</p>
      </div>

      <div
        role="img"
        aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}
        className="flex gap-4"
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={cn(
              "size-3.5 rounded-full border-[1.5px] transition-colors duration-160 ease-out",
              i < pin.length ? "border-ink bg-ink" : "border-rule-strong bg-transparent",
              error && "border-destructive",
            )}
          />
        ))}
      </div>

      <p role="alert" aria-live="assertive" className="-my-3 min-h-[1.25rem] text-ui text-destructive">
        {error}
      </p>

      <div role="group" aria-label="Keypad" className="grid w-full grid-cols-3 gap-3">
        {KEYPAD.flat().map((key, i) =>
          key === "" ? (
            <span key={i} aria-hidden="true" />
          ) : key === "back" ? (
            <button
              key={i}
              type="button"
              onClick={() => press("back")}
              disabled={checking || blocked || pin.length === 0}
              aria-label="Delete"
              className="press grid h-16 place-items-center rounded-full text-ink hover:bg-sand disabled:opacity-40"
            >
              <IconBackspace size={26} aria-hidden="true" />
            </button>
          ) : (
            <button
              key={i}
              type="button"
              onClick={() => press(key)}
              disabled={checking || blocked}
              className="press grid h-16 place-items-center rounded-full border border-rule bg-sheet font-reading text-[1.75rem] text-ink shadow-pressed hover:bg-sand disabled:opacity-50"
            >
              {key}
            </button>
          ),
        )}
      </div>

      <div className="flex flex-col items-center gap-1 pt-2">
        <p className="text-ui-sm text-pencil">Forgot your PIN?</p>
        <SignOutButton variant="ghost" size="sm" label="Sign out of this account" />
      </div>
    </div>
  );
}
