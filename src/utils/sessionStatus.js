/**
 * A therapy session that is booked and still to happen. The therapist's side writes
 * "confirmed" as well as "scheduled", and a call that has been opened is "in_progress";
 * screens that looked for "scheduled" alone hid the session and its Join button.
 */
export function isBookedSession(status) {
  return ['scheduled', 'confirmed', 'accepted', 'in_progress', 'in-progress'].includes(String(status || '').toLowerCase());
}

const DEAD = ['cancelled', 'canceled', 'rejected', 'declined', 'no_show', 'no-show'];
const startOf = (s) => new Date(s?.scheduledTime || s?.scheduledAt || s?.startsAt || 0).getTime();

/** Coming sessions soonest first, then past and cancelled ones, latest first. */
export function nextUpFirst(a, b) {
  const now = Date.now() - 2 * 60 * 60 * 1000; // a session under way still counts as coming
  const coming = (s) => startOf(s) >= now && !DEAD.includes(String(s?.status || '').toLowerCase());
  if (coming(a) !== coming(b)) return coming(a) ? -1 : 1;
  return coming(a) ? startOf(a) - startOf(b) : startOf(b) - startOf(a);
}
