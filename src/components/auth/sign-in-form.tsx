"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SystemHeading } from "@/components/system/system-page";
import Turnstile from "@/components/ui/turnstile";
import { requestOTP, verifyOTP } from "@/app/(auth)/auth/actions";
import { CODE_EXPIRY_WORDS, CODE_LENGTH, RESEND_COOLDOWN_SECONDS, cleanCode } from "@/lib/sign-in";
import { loadFresh } from "@/lib/accounts/switching";

const field =
  "h-[50px] rounded-field-lg text-[1rem]";

/**
 * SignIn (SignIn.dc.html): "Welcome in." (or "Add an account." in add mode)
 * with email and Turnstile → "Check your email." with one 6-digit code field
 * (the same email has a sign-in link). A full code submits itself; Continue
 * does too. "Use a different email" and "Resend code" (after 30 seconds) sit
 * under it. In add mode the account that's signed in now stays signed in
 * (the server keeps it). `beforeForm` (other accounts on this browser, a
 * link error) shows under the heading on the email step.
 */
export default function SignInForm({
  adding = false,
  beforeForm,
}: {
  adding?: boolean;
  beforeForm?: React.ReactNode;
}) {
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

  const codeRef = React.useRef<HTMLInputElement>(null);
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
        window.setTimeout(() => codeRef.current?.focus(), 50);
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
      window.setTimeout(() => codeRef.current?.focus(), 0);
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setVerifying(false);
  };

  if (step === "email") {
    return (
      <div className="flex flex-col gap-[18px]">
        <SystemHeading size="lg" title={adding ? "Add an account." : "Welcome in."}>
          <p>
            No passwords. Enter your email and we&apos;ll send a code. New here? The same code creates your account.
          </p>
        </SystemHeading>

        {beforeForm}

        <form
          className="flex flex-col gap-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            send(false);
          }}
          noValidate
        >
          <label htmlFor="sign-in-email" className="flex flex-col gap-1.5 text-ui-sm text-pencil">
            Email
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
              className={field}
            />
          </label>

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
            className="text-[1rem]"
          >
            {sending ? "Sending…" : "Email me a code"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <SystemHeading size="lg" title="Check your email.">
        <p>
          We sent a 6-digit code to <strong className="break-all font-semibold text-ink">{email}</strong>. It expires
          in {CODE_EXPIRY_WORDS}. The same email has a sign-in link too.
        </p>
      </SystemHeading>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          verify(code);
        }}
        className="flex flex-col gap-3.5"
      >
        <label htmlFor="sign-in-code" className="flex flex-col gap-1.5 text-ui-sm text-pencil">
          6-digit code
          <Input
            ref={codeRef}
            id="sign-in-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={CODE_LENGTH + 6}
            value={code}
            disabled={verifying}
            invalid={!!error}
            aria-describedby={error ? "sign-in-code-error" : notice ? "sign-in-code-notice" : undefined}
            onChange={(e) => {
              // Spaces and dashes from a pasted code are dropped; a full code submits.
              const clean = cleanCode(e.target.value);
              setCode(clean);
              if (clean.length === CODE_LENGTH) verify(clean);
            }}
            className="h-14 rounded-field-lg text-[1.5rem] font-medium tracking-[0.4em] tabular-nums"
          />
        </label>

        {error && (
          <p id="sign-in-code-error" role="alert" className="text-ui text-destructive">
            {error}
          </p>
        )}
        {notice && !error && (
          <p id="sign-in-code-notice" role="status" className="text-ui text-pencil">
            {notice}
          </p>
        )}

        <Button
          type="submit"
          variant="accent"
          size="lg"
          block
          loading={verifying}
          disabled={code.length !== CODE_LENGTH}
          className="text-[1rem]"
        >
          {verifying ? "Signing in…" : "Continue"}
        </Button>

        {/* A new code needs a fresh Turnstile check. */}
        <Turnstile key={turnstileKey} onVerify={setTurnstileToken} onExpire={() => setTurnstileToken(null)} />

        <div className="flex items-center justify-between text-ui">
          <button
            type="button"
            className="tap-extend inline-flex min-h-tap items-center text-pencil hover:text-ink"
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
              setNotice(null);
              window.setTimeout(() => emailRef.current?.focus(), 50);
            }}
          >
            Use a different email
          </button>
          <button
            type="button"
            className="tap-extend inline-flex min-h-tap items-center text-coral-ink hover:underline disabled:text-pencil disabled:no-underline"
            onClick={() => send(true)}
            disabled={sending || cooldown > 0 || waitingForCheck}
          >
            {sending ? "Sending…" : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
        </div>
        <p className="text-ui-sm text-pencil">Didn&apos;t get it? Check your spam folder, then resend.</p>
      </form>
    </div>
  );
}
