/**
 * Reads a whole number from a query string value, limited to a range. Without
 * the limit, ?days=1000000000 would keep the server busy for that many queries.
 */
export function queryInt(value, { fallback, min = 1, max }) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
