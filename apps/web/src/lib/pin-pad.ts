/**
 * The lock screen's keypad (System). Import-free for `node --test`.
 */

export const PIN_LENGTH = 4;

/** The keypad, row by row: "back" deletes, "" is an empty cell. */
export const KEYPAD = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["", "0", "back"],
] as const;

/** The PIN after a key press (digit, "back", or a keyboard key). */
export function pressKey(pin: string, key: string): string {
  if (key === "back" || key === "Backspace") return pin.slice(0, -1);
  if (key === "Escape") return "";
  if (/^\d$/.test(key) && pin.length < PIN_LENGTH) return pin + key;
  return pin;
}

/** "Wrong PIN. 3 tries left." */
export function wrongPinMessage(remaining: number | undefined): string {
  if (remaining === undefined) return "That PIN didn't work.";
  if (remaining <= 0) return "Too many tries. Ostracon stays locked for now: try again later, or sign out.";
  return `Wrong PIN. ${remaining} ${remaining === 1 ? "try" : "tries"} left.`;
}
