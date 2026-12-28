/**
 * The calendar date of a moment where the person is, as YYYY-MM-DD.
 *
 * toISOString() gives the UTC date instead, so east of Ghana a session showed
 * under the day before it. Returns '' for a missing or unreadable date.
 */
export function localYmd(value) {
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The first of the month `by` months away. Stepping from the 31st must not skip a month. */
export const stepMonth = (date, by) => new Date(date.getFullYear(), date.getMonth() + by, 1);
