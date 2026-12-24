/**
 * Words for a follow-up period (how long a patient can message a clinician
 * after a visit). Kept apart from the screens so web wording is tested once.
 */
export const dayText = (iso) => {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};

export const daysLeftText = (n) => (n <= 0 ? 'Last day today' : n === 1 ? '1 day left' : `${n} days left`);

/** 'closed' | 'visit' | 'kept' | 'ending' | 'open' | null (nothing to show) */
export function followUpState(p) {
  if (!p || p.enabled === false || !p.lastDay) return null;
  if (!p.open) return 'closed';
  if (p.nextVisitAt) return 'visit';
  if (p.keptOpen) return 'kept';
  return p.daysLeft <= 3 ? 'ending' : 'open';
}
