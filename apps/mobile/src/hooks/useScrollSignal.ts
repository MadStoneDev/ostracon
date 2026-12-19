import { useEffect, useRef } from "react";

/**
 * Runs `scroll` when `signal` goes up: your profile's avatar tapped again
 * (F.37). Undefined (another tab of the profile is showing) and the first
 * value do nothing.
 */
export function useScrollSignal(signal: number | undefined, scroll: () => void) {
  const latest = useRef(scroll);
  const last = useRef(signal);
  useEffect(() => {
    latest.current = scroll;
  });
  useEffect(() => {
    const before = last.current;
    last.current = signal;
    if (signal !== undefined && before !== undefined && signal > before) latest.current();
  }, [signal]);
}
