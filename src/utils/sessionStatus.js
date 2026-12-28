/**
 * A therapy session that is booked and still to happen. The therapist's side writes
 * "confirmed" as well as "scheduled", and a call that has been opened is "in_progress";
 * screens that looked for "scheduled" alone hid the session and its Join button.
 */
export function isBookedSession(status) {
  return ['scheduled', 'confirmed', 'accepted', 'in_progress', 'in-progress'].includes(String(status || '').toLowerCase());
}
