"use client";

import { useState } from "react";
import { YearDatePicker } from "@/components/ui/year-date-picker";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { useUserSettings } from "@/components/settings/use-user-settings";

/**
 * Date of birth: set once (the database refuses changes after that, and
 * only accepts adults). Needed before the NSFW switch can be turned on.
 */
export default function DateOfBirthSetting() {
  const { settings, saveDateOfBirth } = useUserSettings();
  const [picked, setPicked] = useState<Date | undefined>();
  const [saving, setSaving] = useState(false);

  if (!settings) return <p className="text-ui text-pencil">Loading…</p>;
  const stored = settings.date_of_birth ? new Date(settings.date_of_birth) : undefined;

  const save = async () => {
    if (!picked) return;
    setSaving(true);
    const ok = await saveDateOfBirth(picked.toISOString());
    setSaving(false);
    toast(
      ok
        ? { title: "Date of birth saved" }
        : { title: "That date of birth wasn't accepted", description: "Ostracon is for adults only.", variant: "destructive" },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-ui font-medium" id="dob-label">
        Date of birth
      </span>
      <div className="flex flex-wrap items-center gap-2" aria-labelledby="dob-label" role="group">
        <YearDatePicker value={stored ?? picked} onChange={setPicked} disabled={!!stored || saving} />
        {!stored && (
          <Button size="sm" onClick={save} loading={saving} disabled={!picked}>
            Save date of birth
          </Button>
        )}
      </div>
      <p className="text-ui-xs text-pencil">
        {stored
          ? "To change it, contact support."
          : "You can only set this once. It's needed before you can choose to see NSFW posts."}
      </p>
    </div>
  );
}
