"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { SettingsControlRow, SettingsSection } from "@/components/settings/settings-ui";
import { toast } from "@/hooks/use-toast";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);

/** Settings → Security: the app lock PIN (4 digits, asked for when the app is locked). */
export default function PinLockSetting({ initialHasPin }: { initialHasPin: boolean }) {
  const [hasPin, setHasPin] = useState(initialHasPin);
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setPin("");
    setAgain("");
    setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) return setError("Your PIN needs 4 digits.");
    if (pin !== again) return setError("The PINs don't match. Try again.");
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/pin/set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Couldn't set your PIN.");
        return;
      }
      setHasPin(true);
      setOpen(false);
      reset();
      toast({ title: "PIN lock is on" });
      // The lock reads the new state on load.
      setTimeout(() => window.location.reload(), 250);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const res = await fetch("/api/pin/remove", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      toast({ title: "Couldn't remove your PIN", variant: "destructive" });
      return;
    }
    setHasPin(false);
    toast({ title: "PIN lock is off" });
    setTimeout(() => window.location.reload(), 250);
  };

  return (
    <SettingsSection title="PIN lock">
      <SettingsControlRow
        label="App lock PIN"
        hint={hasPin ? "On. Ostracon asks for your PIN when it's locked." : "Set a 4-digit PIN to lock Ostracon on this account."}
      >
        {hasPin ? (
          <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(true)}>
            Remove PIN
          </Button>
        ) : (
          <Button size="sm" onClick={() => setOpen(true)}>
            Set PIN
          </Button>
        )}
      </SettingsControlRow>

      <Sheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <SheetContent title="Set a PIN" description="4 digits. You'll need it to unlock Ostracon.">
          <form onSubmit={save} className="flex flex-col gap-4">
            <Field htmlFor="new-pin" label="PIN">
              <Input
                id="new-pin"
                value={pin}
                onChange={(e) => setPin(digits(e.target.value))}
                inputMode="numeric"
                autoComplete="new-password"
                type="password"
                maxLength={4}
                className="tracking-[0.5em]"
                autoFocus
              />
            </Field>
            <Field htmlFor="confirm-pin" label="PIN again" error={error}>
              <Input
                id="confirm-pin"
                value={again}
                onChange={(e) => setAgain(digits(e.target.value))}
                inputMode="numeric"
                autoComplete="new-password"
                type="password"
                maxLength={4}
                className="tracking-[0.5em]"
                invalid={!!error}
              />
            </Field>
            <Button type="submit" loading={saving} disabled={pin.length !== 4 || again.length !== 4}>
              Set PIN
            </Button>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove your PIN?"
        description="Ostracon won't ask for a PIN any more."
        confirmLabel="Remove"
        onConfirm={remove}
      />
    </SettingsSection>
  );
}
