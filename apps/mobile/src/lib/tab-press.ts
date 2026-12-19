import { useEffect, useRef } from "react";
import type { TabName } from "./shell";

/** Tapping the tab you're already on (your profile scrolls to the top, F.37). */
const listeners = new Set<(tab: TabName) => void>();

export function tabPressedAgain(tab: TabName) {
  for (const l of listeners) l(tab);
}

export function useTabPressedAgain(tab: TabName | null, run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!tab) return;
    const l = (t: TabName) => {
      if (t === tab) latest.current();
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [tab]);
}
