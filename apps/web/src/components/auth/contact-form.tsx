"use client";

import React, { useState } from "react";

import BigButton from "@/components/ui/big-button";
import Turnstile from "@/components/ui/turnstile";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCircleCheck,
} from "@tabler/icons-react";
import { ContactReasonCombobox } from "@/components/ui/contact-reason-combobox";
import { sendSupportMessage } from "@/actions/support-actions";
import {
  SUPPORT_LIMITS,
  SUPPORT_REASONS,
  validateSupportMessage,
  type SupportFieldErrors,
} from "@ostracon/shared/support";
import { SUPPORT_EMAIL } from "@ostracon/shared/legal";

type Status =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "sent" }
  | { state: "failed"; error: string };

const EMPTY = { name: "", username: "", email: "", reason: "", message: "" };

const inputClass =
  "min-h-[46px] w-full rounded-field border border-rule-strong bg-sheet px-3.5 py-2.5 font-sans text-ui-lg text-ink placeholder:text-pencil/80 transition-colors duration-200 ease-out hover:border-pencil/60 focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive";

export default function ContactForm({
  defaultReason,
  defaultEmail,
  defaultUsername,
}: {
  defaultReason?: string;
  defaultEmail?: string;
  defaultUsername?: string;
}) {
  const initialReason = SUPPORT_REASONS.some((r) => r.value === defaultReason)
    ? (defaultReason as string)
    : "";
  const [formData, setFormData] = useState({
    ...EMPTY,
    reason: initialReason,
    email: defaultEmail ?? "",
    username: defaultUsername ?? "",
  });
  const [errors, setErrors] = useState<SupportFieldErrors>({});
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const needsToken = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const sending = status.state === "sending";

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;

    const check = validateSupportMessage(formData);
    if (!check.ok) {
      setErrors(check.errors);
      setStatus({ state: "idle" });
      return;
    }
    setErrors({});

    if (needsToken && !turnstileToken) {
      setStatus({
        state: "failed",
        error: "Please complete the verification check below.",
      });
      return;
    }

    setStatus({ state: "sending" });
    try {
      const result = await sendSupportMessage({
        ...formData,
        turnstileToken,
      });
      if (result.success) {
        setStatus({ state: "sent" });
        setFormData({ ...EMPTY });
      } else {
        setErrors(result.fieldErrors ?? {});
        setStatus({ state: "failed", error: result.error });
      }
    } catch {
      setStatus({
        state: "failed",
        error: `We couldn't send your message. Please try again, or email ${SUPPORT_EMAIL}.`,
      });
    } finally {
      // Turnstile tokens are single-use.
      setTurnstileToken(null);
      setTurnstileKey((k) => k + 1);
    }
  };

  if (status.state === "sent") {
    return (
      <div
        role="status"
        className="mt-10 max-w-sm p-4 rounded-card border border-rule-strong bg-sheet text-ink"
      >
        <div className="flex items-start gap-3">
          <IconCircleCheck
            size={24}
            stroke={1.5}
            aria-hidden="true"
            className="flex-shrink-0 text-ink"
          />
          <div>
            <p className="font-semibold">Message sent</p>
            <p className="mt-1 text-ui text-pencil">
              Thanks for getting in touch. We&apos;ll reply to the email
              address you gave us, usually within a few days.
            </p>
            <button
              type="button"
              onClick={() => setStatus({ state: "idle" })}
              className="mt-1 inline-flex min-h-tap items-center text-ui font-semibold text-coral-ink underline-offset-2 hover:underline"
            >
              Send another message
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-10 flex flex-col items-start gap-5 max-w-sm"
    >
      <Field error={errors.name}>
        <input
          type="text"
          name="name"
          value={formData.name}
          placeholder="Your name"
          onChange={handleChange}
          maxLength={SUPPORT_LIMITS.name}
          autoComplete="name"
          disabled={sending}
          aria-invalid={!!errors.name}
          className={inputClass}
        />
      </Field>

      <Field error={errors.username}>
        <input
          type="text"
          name="username"
          value={formData.username}
          placeholder="Your username (optional)"
          onChange={handleChange}
          maxLength={SUPPORT_LIMITS.username + 1}
          autoComplete="username"
          disabled={sending}
          aria-invalid={!!errors.username}
          className={inputClass}
        />
      </Field>

      <Field error={errors.email}>
        <input
          type="email"
          name="email"
          value={formData.email}
          placeholder="Your email address"
          onChange={handleChange}
          maxLength={SUPPORT_LIMITS.email}
          autoComplete="email"
          disabled={sending}
          aria-invalid={!!errors.email}
          className={inputClass}
        />
      </Field>

      <Field error={errors.reason}>
        <ContactReasonCombobox
          value={formData.reason}
          onChange={(value) =>
            setFormData((prev) => ({ ...prev, reason: value }))
          }
        />
      </Field>

      <Field error={errors.message}>
        <textarea
          name="message"
          value={formData.message}
          placeholder="How can we help?"
          onChange={handleChange}
          maxLength={SUPPORT_LIMITS.message}
          disabled={sending}
          aria-invalid={!!errors.message}
          className={`${inputClass} h-32`}
        />
      </Field>

      <Turnstile
        key={turnstileKey}
        onVerify={setTurnstileToken}
        onExpire={() => setTurnstileToken(null)}
      />

      {status.state === "failed" && (
        <div
          role="alert"
          className="w-full p-3 rounded-field bg-destructive/10 text-destructive text-ui flex items-start gap-2"
        >
          <IconAlertTriangle
            size={18}
            stroke={1.5}
            aria-hidden="true"
            className="flex-shrink-0"
          />
          <span>
            <strong>Not sent.</strong> {status.error}
          </span>
        </div>
      )}

      <BigButton
        title={sending ? "Sending your message..." : "Send Message"}
        indicator={<IconArrowRight size={26} strokeWidth={1.5} aria-hidden="true" />}
        active={!sending}
        disabled={sending}
        type="submit"
        className="mt-5"
      />
    </form>
  );
}

function Field({
  error,
  children,
}: {
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 w-full">
      {children}
      {error && (
        <span className="text-ui text-destructive">{error}</span>
      )}
    </div>
  );
}
