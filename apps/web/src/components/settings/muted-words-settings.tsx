"use client";

import { useState } from "react";
import { IconPlus, IconX } from "@tabler/icons-react";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  MUTE_DURATION_OPTIONS,
  MUTED_WORD_MAX_LENGTH,
  MUTED_WORD_PLACEHOLDER,
  MUTED_WORDS_EMPTY,
  mutedUntilLabel,
  mutedWordError,
  type MuteDuration,
  type MutedWord,
} from "@ostracon/shared/muted-words";

/**
 * Settings › Muted words (MutedWords.dc.html): add a word or phrase for a
 * time, remove it. Saved through the JSON API (POST/DELETE
 * /api/muted-words), the same as the app.
 */
export default function MutedWordsSettings({ initial }: { initial: MutedWord[] | null }) {
  const [words, setWords] = useState<MutedWord[]>(initial ?? []);
  const [phrase, setPhrase] = useState("");
  const [duration, setDuration] = useState<MuteDuration>("forever");
  const [error, setError] = useState<string | null>(initial ? null : "Couldn't load your muted words. Refresh to try again.");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const invalid = mutedWordError(phrase);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/muted-words", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ phrase, duration }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof body.error === "string" ? body.error : "Couldn't mute that. Try again.");
        return;
      }
      const word = body.word as MutedWord;
      setWords((prev) => [word, ...prev.filter((w) => w.id !== word.id && w.phrase.toLowerCase() !== word.phrase.toLowerCase())]);
      setPhrase("");
      toast({ title: `Muted “${word.phrase}”` });
    } catch {
      setError("Couldn't mute that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(word: MutedWord) {
    setRemoving(word.id);
    try {
      const res = await fetch(`/api/muted-words/${word.id}`, { method: "DELETE", credentials: "same-origin" });
      if (!res.ok) throw new Error();
      setWords((prev) => prev.filter((w) => w.id !== word.id));
      toast({ title: `Unmuted “${word.phrase}”` });
    } catch {
      toast({ title: "Couldn't unmute that. Try again.", variant: "destructive" });
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="flex flex-col gap-[14px]">
      <form onSubmit={add} className="flex gap-2">
        <label htmlFor="muted-word" className="sr-only">
          {MUTED_WORD_PLACEHOLDER}
        </label>
        <Input
          id="muted-word"
          value={phrase}
          onChange={(e) => {
            setPhrase(e.target.value);
            if (error) setError(null);
          }}
          placeholder={MUTED_WORD_PLACEHOLDER}
          maxLength={MUTED_WORD_MAX_LENGTH}
          autoComplete="off"
          invalid={!!error}
          aria-describedby={error ? "muted-word-error" : undefined}
          className="flex-1"
        />
        <button
          type="submit"
          aria-label="Add"
          disabled={busy}
          className="press flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-pill bg-coral text-on-coral disabled:opacity-50"
        >
          <IconPlus size={20} stroke={1.5} aria-hidden="true" />
        </button>
      </form>
      {error && (
        <p id="muted-word-error" role="alert" className="-mt-2 text-ui-xs text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mute for">
        <span className="text-ui text-pencil">Mute for</span>
        {MUTE_DURATION_OPTIONS.map((o) => {
          const on = duration === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => setDuration(o.value)}
              className={cn(
                "press tap-extend h-[34px] rounded-pill border px-3 text-ui font-medium",
                on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-transparent text-ink hover:bg-sand",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col overflow-hidden rounded-card border border-rule bg-sheet [&>*+*]:border-t [&>*+*]:border-sand">
        {words.length === 0 ? (
          <p className="px-4 py-4 text-ui text-pencil">{MUTED_WORDS_EMPTY}</p>
        ) : (
          words.map((w) => (
            <div key={w.id} className="flex min-h-[54px] items-center gap-2.5 py-1 pl-[14px] pr-1.5">
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="break-words text-ui-lg font-medium">{w.phrase}</span>
                <span className="text-ui-xs text-pencil">{mutedUntilLabel(w.expiresAt)}</span>
              </span>
              <button
                type="button"
                aria-label={`Unmute ${w.phrase}`}
                disabled={removing === w.id}
                onClick={() => remove(w)}
                className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-pencil hover:bg-sand hover:text-ink disabled:opacity-50"
              >
                <IconX size={18} stroke={1.5} aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
