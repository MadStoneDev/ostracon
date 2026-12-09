"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_READER_TEXT_SIZE,
  READER_TEXT_SIZE_KEY,
  nextReaderTextSize,
  parseReaderTextSize,
  type ReaderTextSize,
} from "@ostracon/shared/reader-text-size";

// Same-tab changes (the storage event only fires in other tabs).
const listeners = new Set<() => void>();
// This visit's choice, for when storage is blocked.
let chosen: ReaderTextSize | null = null;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readStored(): ReaderTextSize {
  try {
    const stored = localStorage.getItem(READER_TEXT_SIZE_KEY);
    return stored ? parseReaderTextSize(stored) : (chosen ?? DEFAULT_READER_TEXT_SIZE);
  } catch {
    return chosen ?? DEFAULT_READER_TEXT_SIZE; // storage blocked
  }
}

/**
 * The reader's text size, remembered on this device (localStorage) and the
 * same in every open tab. The server renders the default.
 */
export function useReaderTextSize() {
  const size = useSyncExternalStore(subscribe, readStored, () => DEFAULT_READER_TEXT_SIZE);

  const choose = useCallback((next: ReaderTextSize) => {
    chosen = next;
    try {
      localStorage.setItem(READER_TEXT_SIZE_KEY, next);
    } catch {
      // Not remembered this time.
    }
    listeners.forEach((l) => l());
  }, []);

  const cycle = useCallback(() => choose(nextReaderTextSize(size)), [choose, size]);

  return { size, choose, cycle };
}
