"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { updateProfile } from "@/actions/profile-actions";
import { MAX_DISPLAY_NAME_LENGTH, nameAndHandle } from "@ostracon/shared/display-name";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

/**
 * Settings → Profile: the optional display name ("Sal Marin · @handle").
 * Checked by the server's text moderation before it's saved.
 */
export default function DisplayNameSetting({
  username,
  initial,
}: {
  username: string;
  initial: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = value.trim() !== saved.trim();

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    setError(null);
    const result = await updateProfile({ displayName: value });
    setSaving(false);
    if (!result.success) {
      setError(result.error ?? "Couldn't save your display name");
      return;
    }
    setSaved(value.trim());
    setValue(value.trim());
    toast({ title: value.trim() ? "Display name saved" : "Display name removed" });
    router.refresh();
  };

  return (
    <form onSubmit={save} className="mb-4 flex flex-col gap-2">
      <Field
        htmlFor="display-name"
        label="Display name"
        hint={`Optional. Shows as “${nameAndHandle(value, username)}”. Never shown on anonymous posts.`}
        error={error}
      >
        <Input
          id="display-name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          placeholder="Your name, or leave it empty"
          autoComplete="nickname"
          invalid={!!error}
          aria-describedby={error ? "display-name-error" : undefined}
        />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" loading={saving} disabled={!changed}>
          Save display name
        </Button>
        <span className="text-ui-sm text-pencil tabular-nums" aria-live="polite">
          {[...value].length}/{MAX_DISPLAY_NAME_LENGTH}
        </span>
      </div>
    </form>
  );
}
