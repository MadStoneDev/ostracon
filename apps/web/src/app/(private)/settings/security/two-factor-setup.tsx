"use client";

import { useState } from "react";
import Image from "next/image";
import { createClient } from "@/utils/supabase/client";
import { toast } from "@/hooks/use-toast";
import {
  IconShieldCheck,
  IconShieldOff,
  IconCopy,
  IconCheck,
} from "@tabler/icons-react";
import { buttonVariants } from "@/components/ui/button";
import { TWO_STEP } from "@ostracon/shared/account-copy";

type TwoFactorSetupProps = {
  isMfaEnabled: boolean;
  factorId?: string;
};

export default function TwoFactorSetup({
  isMfaEnabled: initialEnabled,
  factorId: initialFactorId,
}: TwoFactorSetupProps) {
  const supabase = createClient();

  const [isMfaEnabled, setIsMfaEnabled] = useState(initialEnabled);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Turning off asks for a current code first (F.34, the same as the app).
  const [turningOff, setTurningOff] = useState(false);
  const [offCode, setOffCode] = useState("");
  const [offError, setOffError] = useState<string | null>(null);

  // Enrollment state
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | undefined>(initialFactorId);
  const [verifyCode, setVerifyCode] = useState("");

  /** Removes authenticators started but never confirmed (a cancelled setup), which would block a new one. */
  const clearUnverified = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) {
      if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  };

  const handleEnroll = async () => {
    setIsLoading(true);
    try {
      await clearUnverified();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Ostracon Authenticator",
      });

      if (error) {
        toast({ title: error.message, variant: "destructive" });
        return;
      }

      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setFactorId(data.id);
      setIsEnrolling(true);
    } catch {
      toast({ title: TWO_STEP.startFailed, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!factorId || verifyCode.length !== 6) return;

    setIsLoading(true);
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId });
      if (challenge.error) {
        toast({ title: challenge.error.message, variant: "destructive" });
        return;
      }

      const verify = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.data.id,
        code: verifyCode,
      });

      if (verify.error) {
        toast({ title: TWO_STEP.badCode, variant: "destructive" });
        return;
      }

      setIsMfaEnabled(true);
      setIsEnrolling(false);
      setQrCode(null);
      setSecret(null);
      setVerifyCode("");
      toast({ title: TWO_STEP.turnedOn });
    } catch {
      toast({ title: "Verification failed", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisable = async () => {
    if (!factorId) return;
    if (!/^\d{6}$/.test(offCode)) {
      setOffError(TWO_STEP.codeNeeded);
      return;
    }

    setIsLoading(true);
    setOffError(null);
    try {
      const verified = await supabase.auth.mfa.challengeAndVerify({ factorId, code: offCode });
      if (verified.error) {
        setOffError(TWO_STEP.badCode);
        return;
      }
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        setOffError(TWO_STEP.offFailed);
        return;
      }

      setIsMfaEnabled(false);
      setFactorId(undefined);
      setTurningOff(false);
      setOffCode("");
      toast({ title: TWO_STEP.turnedOff });
    } catch {
      setOffError(TWO_STEP.offFailed);
    } finally {
      setIsLoading(false);
    }
  };

  const cancelEnroll = () => {
    const pending = factorId;
    setIsEnrolling(false);
    setQrCode(null);
    setSecret(null);
    setVerifyCode("");
    setFactorId(undefined);
    if (pending) void supabase.auth.mfa.unenroll({ factorId: pending }).catch(() => {});
  };

  const copySecret = () => {
    if (secret) {
      navigator.clipboard.writeText(secret);
      toast({ title: TWO_STEP.copied });
    }
  };

  return (
    <div className="rounded-card border border-rule bg-sheet p-6 text-ink">
      <div className="flex items-center gap-3 mb-4">
        {isMfaEnabled ? (
          <IconShieldCheck size={24} stroke={1.5} className="text-ink" aria-hidden="true" />
        ) : (
          <IconShieldOff size={24} stroke={1.5} className="text-pencil" aria-hidden="true" />
        )}
        <div>
          <h2 className="font-reading text-lg font-semibold text-ink">{TWO_STEP.name}</h2>
          <p className="text-ui text-pencil">{isMfaEnabled ? TWO_STEP.on : TWO_STEP.off}</p>
        </div>
      </div>

      {/* Enabled state */}
      {isMfaEnabled && !isEnrolling && !turningOff && (
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-rule-strong px-3 py-1 text-ui font-medium text-ink">
            <IconCheck size={16} stroke={1.5} aria-hidden="true" />
            On
          </span>
          <button
            onClick={() => {
              setOffCode("");
              setOffError(null);
              setTurningOff(true);
            }}
            disabled={isLoading}
            className="press inline-flex min-h-tap items-center rounded-pill px-4 text-ui font-medium text-destructive transition-colors duration-200 ease-out hover:bg-destructive/10 disabled:opacity-50"
          >
            {isLoading ? "…" : TWO_STEP.turnOff}
          </button>
        </div>
      )}

      {/* Setup state */}
      {!isMfaEnabled && !isEnrolling && (
        <button
          onClick={handleEnroll}
          disabled={isLoading}
          className={buttonVariants({ variant: "accent" })}
        >
          {isLoading ? "Setting up…" : TWO_STEP.turnOn}
        </button>
      )}

      {/* Enrollment flow */}
      {isEnrolling && qrCode && (
        <div className="mt-4 space-y-4">
          <p className="text-ui text-ink">{TWO_STEP.scan}</p>

          <div className="flex justify-center p-4 bg-white rounded-card w-fit mx-auto">
            <Image
              src={qrCode}
              alt="QR code for your authenticator app"
              width={200}
              height={200}
              unoptimized
            />
          </div>

          {secret && (
            <div className="flex items-center gap-2 rounded-field bg-sand py-1 pl-3 pr-1 text-ui text-ink">
              <code className="flex-grow font-mono break-all">{secret}</code>
              <button
                onClick={copySecret}
                className="press inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-ink transition-colors duration-200 ease-out hover:bg-sheet"
                title={TWO_STEP.copySecret}
                aria-label={TWO_STEP.copySecret}
              >
                <IconCopy size={18} stroke={1.5} aria-hidden="true" />
              </button>
            </div>
          )}

          <div>
            <label htmlFor="mfa-verify-code" className="block text-ui font-medium text-ink mb-2">
              {TWO_STEP.setupCode}
            </label>
            <div className="flex gap-2">
              <input
                id="mfa-verify-code"
                type="text"
                value={verifyCode}
                onChange={(e) =>
                  setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                className="h-11 min-w-0 flex-grow rounded-field border border-rule-strong bg-sheet px-3 text-center font-mono text-lg tracking-widest text-ink placeholder:text-pencil/80 transition-colors duration-200 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
                maxLength={6}
                inputMode="numeric"
              />
              <button
                onClick={handleVerify}
                disabled={isLoading || verifyCode.length !== 6}
                className={buttonVariants({ variant: "accent" })}
              >
                {isLoading ? "…" : TWO_STEP.confirmSetup}
              </button>
            </div>
          </div>

          <button
            onClick={cancelEnroll}
            disabled={isLoading}
            className="inline-flex min-h-tap items-center text-ui text-pencil transition-colors duration-200 ease-out hover:text-ink"
          >
            {TWO_STEP.cancelSetup}
          </button>
        </div>
      )}

      {/* Turning off: a current code first */}
      {isMfaEnabled && turningOff && (
        <form
          className="mt-2 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void handleDisable();
          }}
        >
          <h3 className="font-reading text-base font-semibold text-ink">{TWO_STEP.turnOffTitle}</h3>
          <label htmlFor="mfa-off-code" className="block text-ui text-ink">
            {TWO_STEP.turnOffCode}
          </label>
          <div className="flex gap-2">
            <input
              id="mfa-off-code"
              type="text"
              value={offCode}
              onChange={(e) => setOffCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              autoComplete="one-time-code"
              aria-invalid={offError ? true : undefined}
              aria-describedby={offError ? "mfa-off-error" : undefined}
              className="h-11 min-w-0 flex-grow rounded-field border border-rule-strong bg-sheet px-3 text-center font-mono text-lg tracking-widest text-ink placeholder:text-pencil/80 transition-colors duration-200 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50"
              maxLength={6}
              inputMode="numeric"
              autoFocus
            />
            <button
              type="submit"
              disabled={isLoading || offCode.length !== 6}
              className={buttonVariants({ variant: "danger" })}
            >
              {isLoading ? "…" : TWO_STEP.turnOff}
            </button>
          </div>
          {offError && (
            <p id="mfa-off-error" role="alert" className="text-ui text-destructive">
              {offError}
            </p>
          )}
          <button
            type="button"
            onClick={() => setTurningOff(false)}
            disabled={isLoading}
            className="inline-flex min-h-tap items-center text-ui text-pencil transition-colors duration-200 ease-out hover:text-ink"
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
