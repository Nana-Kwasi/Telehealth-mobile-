/**
 * The date of an appointment if it counts as a visit, otherwise ''.
 * "Last visit" used to take the newest date of any kind, so a booking for next
 * week, or one that was cancelled, was shown as a visit that had happened.
 */
const NOT_A_VISIT = new Set(['cancelled', 'canceled', 'declined', 'rejected', 'no_show', 'missed', 'expired']);

export function visitDate(appointment) {
  const day = String(appointment?.date || appointment?.scheduledAt || '').slice(0, 10);
  if (!day || NOT_A_VISIT.has(String(appointment.status || '').toLowerCase())) return '';
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (day > today) return '';
  return day < today || String(appointment.status || '').toLowerCase() === 'completed' ? day : '';
}

/** The latest real visit in a list of appointments, or ''. */
export function lastVisitOf(appointments) {
  return (appointments || []).map(visitDate).reduce((a, b) => (b > a ? b : a), '');
}
