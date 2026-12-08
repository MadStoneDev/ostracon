/**
 * A link waiting to open once the app is showing an account's screens: a
 * push tapped while locked, at cold start, or for another account (the app
 * switches, the navigator remounts, then this opens).
 */
let pending: string | null = null;

export const pendingLink = {
  set: (url: string) => {
    pending = url;
  },
  take: () => {
    const url = pending;
    pending = null;
    return url;
  },
};
