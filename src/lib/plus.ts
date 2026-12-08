/**
 * Ostracon+ prices (DESIGN.md). Supporting opens in Phase G; until then
 * public pages mark it "Coming soon". Import-free for `node --test`.
 */
export const PLUS_PRICES = {
  monthly: "A$2.49",
  yearly: "A$24.99",
} as const;

/** "A$2.49/month" (settings row). */
export const PLUS_PRICE_LABEL = `${PLUS_PRICES.monthly}/month`;
