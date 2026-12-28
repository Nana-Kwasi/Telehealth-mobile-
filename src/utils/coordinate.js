/** A latitude or longitude as a number, or null when it was left blank. Number('') and Number(null) are 0: a point in the sea. */
export function coordinate(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
