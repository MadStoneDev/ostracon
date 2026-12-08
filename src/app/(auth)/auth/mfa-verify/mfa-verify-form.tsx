"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { toast } from "@/hooks/use-toast";
import { buttonVariants } from "@/components/ui/button";

export default function MfaVerifyForm() {
  const router = useRouter();
  const supabase = createClient();

  const [code, setCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return;

    setIsLoading(true);
    try {
      // Get the TOTP factor
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const totpFactor = factors?.totp?.[0];

      if (!totpFactor) {
        toast({ title: "No 2FA factor found", variant: "destructive" });
        return;
      }

      // Create challenge
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId: totpFactor.id });

      if (challengeError) {
        toast({ title: challengeError.message, variant: "destructive" });
        return;
      }

      // Verify
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: totpFactor.id,
        challengeId: challenge.id,
        code,
      });

      if (verifyError) {
        toast({
          title: "Invalid code. Please try again.",
          variant: "destructive",
        });
        setCode("");
        return;
      }

      // Success — redirect to explore
      router.push("/explore");
      router.refresh();
    } catch {
      toast({
        title: "Verification failed. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleVerify} className="space-y-4">
      <input
        type="text"
        value={code}
        onChange={(e) =>
          setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
        }
        placeholder="000000"
        className="h-14 w-full rounded-field border border-rule-strong bg-sheet px-4 text-center font-mono text-2xl tracking-[0.5em] text-ink placeholder:text-pencil/80 transition-colors duration-200 ease-out focus-visible:border-coral-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/50 disabled:opacity-50"
        aria-label="6-digit code"
        maxLength={6}
        inputMode="numeric"
        autoFocus
        disabled={isLoading}
      />

      <button
        type="submit"
        disabled={isLoading || code.length !== 6}
        className={buttonVariants({ variant: "primary", size: "lg", block: true })}
      >
        {isLoading ? "Verifying..." : "Verify"}
      </button>

      <button
        type="button"
        onClick={async () => {
          await supabase.auth.signOut();
          router.push("/auth");
        }}
        className="inline-flex min-h-tap w-full items-center justify-center rounded-pill text-ui text-pencil transition-colors duration-200 ease-out hover:text-ink"
      >
        Sign out instead
      </button>
    </form>
  );
}
