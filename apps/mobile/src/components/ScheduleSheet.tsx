import { useState } from "react";
import { ScrollView, View } from "react-native";
import { schedulePresets, scheduleStart } from "@/lib/compose";
import { SPACE } from "@/theme/tokens";
import { Button, Chip, Divider, Field, Row, Sheet, Txt } from "./ui";

/**
 * When a post goes up (Ostracon+): a few ready times, or a day this week
 * and a time. In Write, and to change the time of one already scheduled
 * (`title`, `submit`).
 */
export function ScheduleSheet({
  open,
  title = "Schedule",
  submit = "Schedule for then",
  onClose,
  ...form
}: {
  open: boolean;
  title?: string;
  submit?: string;
  /** The time it has now, if any. */
  value: Date | null;
  onClose: () => void;
  onPick: (at: Date) => void;
  /** "Post now instead" (Write only). */
  onClear?: () => void;
  busy?: boolean;
  /** Why the time wasn't saved. */
  failed?: string | null;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {/* Mounted while open: it starts from the time the post has now. */}
      {open ? <Times submit={submit} {...form} /> : null}
    </Sheet>
  );
}

function Times({
  value,
  submit,
  onPick,
  onClear,
  busy,
  failed,
}: {
  value: Date | null;
  submit: string;
  onPick: (at: Date) => void;
  onClear?: () => void;
  busy?: boolean;
  failed?: string | null;
}) {
  const [start] = useState(() => scheduleStart(value));
  const [dayOffset, setDayOffset] = useState(start.dayOffset);
  const [time, setTime] = useState(start.time);
  const [error, setError] = useState<string | null>(null);
  const days = start.days.map((i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return { i, label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", ...(i > 6 ? { month: "short" as const } : {}) }) };
  });
  function custom() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
      setError("Use 24-hour time, like 21:30.");
      return;
    }
    const at = new Date();
    at.setDate(at.getDate() + dayOffset);
    at.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (at.getTime() < Date.now() + 60_000) {
      setError("That time has passed. Pick a later one.");
      return;
    }
    setError(null);
    onPick(at);
  }
  return (
    <>
      {schedulePresets().map((p) => (
        <Row key={p.label} label={p.label} detail={p.at.toLocaleString()} onPress={busy ? undefined : () => onPick(p.at)} />
      ))}
      <Divider />
      <View style={{ padding: SPACE.screen, gap: 12 }}>
        <Txt variant="label">Pick a day and time</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {days.map((d) => (
            <Chip key={d.i} label={d.label} selected={dayOffset === d.i} onPress={() => setDayOffset(d.i)} />
          ))}
        </ScrollView>
        <Field label="Time" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" maxLength={5} error={error ?? failed} />
        <Button label={submit} full loading={busy} onPress={custom} />
        {value && onClear ? <Button label="Post now instead" kind="ghost" onPress={onClear} /> : null}
      </View>
    </>
  );
}
