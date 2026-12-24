/**
 * Ostracon+ prices (DESIGN.md) and whether it's on sale. Supporting opens
 * in Phase G; until then (F.31) no page shows a price, a buy button or an
 * upsell, only PLUS_COMING_SOON, and POST /api/stripe/checkout refuses.
 * The supporter badge and the admin grant keep working. For
 * `node --test`.
 */
export const PLUS_PRICES = {
  monthly: "A$2.49",
  yearly: "A$24.99",
} as const;

/** "A$2.49/month" (the Settings row, once Ostracon+ is on sale). */
export const PLUS_PRICE_LABEL = `${PLUS_PRICES.monthly}/month`;

/** Phase G turns this on. While it's off, nothing sells Ostracon+. */
export const PLUS_ON_SALE = false;

/** The neutral line shown where Ostracon+ would be sold (the app says it too). */
export { PLUS_COMING_SOON } from "@ostracon/shared/plus-perks";
