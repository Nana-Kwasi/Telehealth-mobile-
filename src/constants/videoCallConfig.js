/** Web app host used for Twilio video room page (same as Firebase Hosting). */
export const VIDEO_CALL_WEB_BASE = 'https://nessahub-47d89.web.app';

export const CALL_JOIN_WINDOW_MS = {
  // The website's rule (utils/sessionJoinWindow): opens 15 minutes early and stays
  // open 30 minutes after the session was due to end. This was 5 minutes, counted
  // from the start, so one side saw Join while the other did not.
  before: 15 * 60 * 1000,
  after: 30 * 60 * 1000,
};

/** How long after its start a call can still be joined. */
export const joinClosesAfterStart = (durationMinutes) =>
  (Number(durationMinutes) || 30) * 60 * 1000 + CALL_JOIN_WINDOW_MS.after;

export const DURATION_OPTIONS = [15, 30, 45, 60, 90];
