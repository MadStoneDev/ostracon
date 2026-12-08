"use client";

import * as React from "react";
import { IconArrowLeft, IconMailCheck } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Turnstile from "@/components/ui/turnstile";
import { requestOTP, verifyOTP } from "@/app/(auth)/auth/actions";
import { CODE_LENGTH, RESEND_COOLDOWN_SECONDS, cleanCode } from "@/lib/sign-in";
import { loadFresh } from "@/lib/accounts/switching";

/**
 * SignIn: email and Turnstile → "Check your email" with six code boxes
 * (the same email has a sign-in link), Resend after 30 seconds, and "Use a
 * different email". A full code submits itself. In add mode the account
 * that's signed in now stays signed in (the server keeps it).
 */
export default function SignInForm({ adding = false }: { adding?: boolean }) {
  const [step, setStep] = React.useState<"email" | "code">("email");
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(0);

  // Turnstile tokens are single use: remount the widget after each request.
  const [turnstileToken, setTurnstileToken] = React.useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = React.useState(0);
  const needsToken = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const waitingForCheck = needsToken && !turnstileToken;

  const boxes = React.useRef<Array<HTMLInputElement | null>>([]);
  const emailRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const send = async (isResend: boolean) => {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestOTP({ email, turnstileToken: turnstileToken || undefined });
      if (result.success) {
        setStep("code");
        setCode("");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        if (isResend) setNotice("We sent a new code. The old one no longer works.");
        window.setTimeout(() => boxes.current[0]?.focus(), 50);
      } else {
        setError(result.error);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSending(false);
      setTurnstileToken(null);
      setTurnstileKey((k) => k + 1);
    }
  };

  const verify = async (value: string) => {
    if (value.length !== CODE_LENGTH || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const result = await verifyOTP({ email, otp: value });
      if (result.success) {
        // Load from scratch: nothing from another account stays on screen.
        loadFresh(result.redirectTo);
        return;
      }
      setError(result.error);
      setCode("");
      window.setTimeout(() => boxes.current[0]?.focus(), 0);
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setVerifying(false);
  };

  const setDigits = (next: string, focusAt?: number) => {
    const clean = cleanCode(next);
    setCode(clean);
    if (focusAt !== undefined) boxes.current[Math.min(focusAt, CODE_LENGTH - 1)]?.focus();
    if (clean.length === CODE_LENGTH) verify(clean);
  };

  if (step === "email") {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(false);
        }}
        noValidate
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sign-in-email">Email</Label>
          <Input
            ref={emailRef}
            id="sign-in-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={sending}
            invalid={!!error}
            aria-describedby={error ? "sign-in-error" : undefined}
          />
        </div>

        <Turnstile key={turnstileKey} onVerify={setTurnstileToken} onExpire={() => setTurnstileToken(null)} />

        {error && (
          <p id="sign-in-error" role="alert" className="text-ui text-destructive">
            {error}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          block
          loading={sending}
          disabled={waitingForCheck || email.trim().length === 0}
        >
          {sending ? "Sending…" : adding ? "Send code to add account" : "Send code"}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-sand">
          <IconMailCheck size={22} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-reading text-title font-medium">Check your email</h2>
          <p className="text-ui text-pencil">
            We sent a 6-digit code to <strong className="break-all font-semibold text-ink">{email}</strong>. Enter it
            below, or tap the sign-in link in the same email.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          verify(code);
        }}
        className="flex flex-col gap-4"
      >
        <fieldset className="flex flex-col gap-2" disabled={verifying}>
          <legend className="sr-only">6-digit code</legend>
          <div className="flex justify-between gap-2" onPaste={(e) => {
            e.preventDefault();
            setDigits(e.clipboardData.getData("text"), CODE_LENGTH - 1);
          }}>
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <input
                key={i}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={i === 0 ? CODE_LENGTH : 1}
                aria-label={`Digit ${i + 1} of ${CODE_LENGTH}`}
                aria-invalid={!!error || undefined}
                value={code[i] ?? ""}
                onChange={(e) => {
                  // Digits always run from the first box (focus moves to
                  // where the code ends), so a box's change rewrites the
                  // code from that box on.
                  const typed = cleanCode(e.target.value);
                  if (!typed) {
                    setCode(code.slice(0, i));
                    return;
                  }
                  setDigits(code.slice(0, i) + typed, i + typed.length);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !code[i] && i > 0) {
                    setCode(code.slice(0, i - 1));
                    boxes.current[i - 1]?.focus();
                  } else if (e.key === "ArrowLeft" && i > 0) {
                    boxes.current[i - 1]?.focus();
                  } else if (e.key === "ArrowRight" && i < CODE_LENGTH - 1) {
                    boxes.current[i + 1]?.focus();
                  }
                }}
                onFocus={(e) => {
                  // Typing always continues where the code ends.
                  if (i > code.length) boxes.current[code.length]?.focus();
                  else e.currentTarget.select();
                }}
                className="h-14 w-full min-w-0 rounded-field border border-rule-strong bg-paper text-center font-reading text-[1.625rem] text-ink transition-colors duration-160 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 aria-[invalid=true]:border-destructive disabled:opacity-60"
              />
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="text-ui text-destructive">
            {error}
          </p>
        )}
        {notice && !error && (
          <p role="status" className="text-ui text-pencil">
            {notice}
          </p>
        )}

        <Button type="submit" size="lg" block loading={verifying} disabled={code.length !== CODE_LENGTH}>
          {verifying ? "Signing in…" : adding ? "Add account" : "Sign in"}
        </Button>
      </form>

      <div className="flex flex-col gap-3 border-t border-rule pt-4">
        <p className="text-ui-sm text-pencil">Didn&apos;t get it? Check your spam folder, or send a new code.</p>
        <Turnstile key={turnstileKey} onVerify={setTurnstileToken} onExpire={() => setTurnstileToken(null)} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-3"
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
              setNotice(null);
              window.setTimeout(() => emailRef.current?.focus(), 50);
            }}
          >
            <IconArrowLeft aria-hidden="true" />
            Use a different email
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => send(true)}
            loading={sending}
            disabled={cooldown > 0 || waitingForCheck}
          >
            {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </Button>
        </div>
      </div>
    </div>
  );
}
