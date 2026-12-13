"use client";

import { useState } from "react";
import { YearDatePicker } from "@/components/ui/year-date-picker";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { useUserSettings } from "@/components/settings/use-user-settings";
import { DATE_OF_BIRTH_COPY } from "@ostracon/shared/age";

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
    // The picked day as YYYY-MM-DD (local), not a UTC instant that could shift a day.
    const ymd = `${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, "0")}-${String(picked.getDate()).padStart(2, "0")}`;
    const res = await saveDateOfBirth(ymd);
    setSaving(false);
    toast(
      res.ok
        ? { title: DATE_OF_BIRTH_COPY.saved }
        : { title: "That date of birth wasn't accepted", description: res.error, variant: "destructive" },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-ui font-medium" id="dob-label">
        {DATE_OF_BIRTH_COPY.label}
      </span>
      <div className="flex flex-wrap items-center gap-2" aria-labelledby="dob-label" role="group">
        <YearDatePicker value={stored ?? picked} onChange={setPicked} disabled={!!stored || saving} />
        {!stored && (
          <Button size="sm" onClick={save} loading={saving} disabled={!picked}>
            {DATE_OF_BIRTH_COPY.save}
          </Button>
        )}
      </div>
      <p className="text-ui-xs text-pencil">
        {stored ? DATE_OF_BIRTH_COPY.lockedHint : DATE_OF_BIRTH_COPY.setHint}
      </p>
    </div>
  );
}
