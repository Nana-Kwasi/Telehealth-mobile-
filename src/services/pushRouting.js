// ─── pushRouting ─────────────────────────────────────────────────────────────
// Where tapping a push notification should land.
//
// The backend already ships a `link` with every notification, but it is a WEB
// path ("/dashboard/messages") because the same notification drives the web
// bell. Nothing on the phone read it, so tapping a notification opened the app
// on whatever screen it was last on — the one thing a person tapping
// "New message from Dr. Mensah" is definitely not asking for.
//
// Screen names differ per role (Messages / MedicalMessages / DoctorMessages),
// so the mapping is resolved against the signed-in role rather than hardcoded.

/**
 * Web link path → screen name, per userIntent. Sub-paths only.
 *
 * Longest match wins, so "/dashboard/appointments/123" resolves to the
 * appointments screen rather than to the first prefix that happens to fit.
 *
 * The bare "/dashboard" root lives in ROOT_SCREEN instead, deliberately: as an
 * entry here it would match every unmapped sub-path as a prefix and silently
 * swallow them to the home screen. An unrecognised link should land on the
 * notification list, which is the one screen guaranteed to be showing the thing
 * that was tapped.
 */
const ROUTES = {
  therapy: {
    '/dashboard/messages':      'Messages',
    '/dashboard/video':         'Video',
    '/dashboard/appointments':  'Schedule',
    '/dashboard/sessions':      'Schedule',
    '/dashboard/couple':        'Home',
    '/dashboard/medications':   'TherapyCare',
    '/dashboard/my-care':       'TherapyCare',
    '/dashboard/prescriptions': 'MedicalPrescriptions',
    '/dashboard/ai-assistant':  'TherapyAiAssistant',
    '/dashboard/support':       'Support',
    '/dashboard/care-plan':     'TherapyCarePlan',
    '/dashboard/schedule': 'Schedule',
    '/dashboard/billing': 'Billing',
    '/dashboard/insurance': 'TherapyInsurance',
    '/dashboard/community': 'TherapyCommunity',
    '/dashboard/journal': 'TherapyJournal',
    '/dashboard/resources': 'Resources',
    '/dashboard/diagnostics': 'MedicalDiagnostic',
    '/dashboard/diagnostic-results': 'MedicalDiagnostic',
    '/dashboard/timeline': 'MedicalTimeline',
    '/dashboard/check-ins': 'TherapyCare',
    '/dashboard/settings': 'Settings',
    '/dashboard/my-records': 'TherapyRecords',
  },
  medical: {
    '/dashboard/messages':      'MedicalMessages',
    '/dashboard/video':         'MedicalVideo',
    '/dashboard/appointments':  'MedicalAppointments',
    '/dashboard/prescriptions': 'MedicalPrescriptions',
    '/dashboard/medications':   'MedicalCare',
    '/dashboard/my-care':       'MedicalCare',
    '/dashboard/diagnostic':    'MedicalDiagnostic',
    '/dashboard/diagnostics':   'MedicalDiagnostic',
    '/dashboard/ai-assistant':  'MedicalAiAssistant',
    '/dashboard/billing': 'MedicalBilling',
    '/dashboard/care-plan': 'MedicalCarePlan',
    '/dashboard/community': 'MedicalCommunity',
    '/dashboard/journal': 'MedicalJournal',
    '/dashboard/diagnostic-results': 'MedicalDiagnostic',
    '/dashboard/timeline': 'MedicalTimeline',
    '/dashboard/check-ins': 'MedicalCare',
    '/dashboard/settings': 'MedicalSettings',
    '/dashboard/my-records': 'MedicalRecords',
    '/dashboard/schedule': 'MedicalAppointments',
  },
  therapist: {
    '/dashboard/messages':      'TherapistMessages',
    '/dashboard/video':         'TherapistVideo',
    '/dashboard/appointments':  'TherapistAppointments',
    '/dashboard/sessions':      'TherapistAppointments',
    '/dashboard/couple':        'TherapistCoupleCases',
    '/dashboard/reports':       'TherapistNotes',
    '/dashboard/check-ins':     'TherapistCheckIns',
    '/dashboard/ai-assistant':  'TherapistAiAssistant',
    '/dashboard/prescription-requests': 'TherapistRxRequests',
    '/dashboard/transfers': 'TherapistTransfers',
    '/dashboard/referrals': 'TherapistReferrals',
    '/dashboard/earnings': 'TherapistEarnings',
    '/dashboard/notes': 'TherapistNotes',
    '/dashboard/community-moderation': 'TherapistCommunityModeration',
    '/dashboard/diagnostic-results': 'TherapistDiagnosticResults',
    '/dashboard/settings': 'TherapistSettings',
    '/dashboard/diagnostics': 'TherapistDiagnosticResults',
    '/dashboard/schedule': 'TherapistSchedule',
    '/dashboard/prescriptions': 'TherapistPrescriptions',
    '/dashboard/clients': 'TherapistClients',
    '/dashboard/mood': 'TherapistMood',
    '/dashboard/resources': 'TherapistResources',
    '/dashboard/report-issue': 'TherapistReportIssue',
    '/dashboard/promotions': 'TherapistPromotions',
    '/dashboard/fee-offers': 'TherapistFeeOffers',
    '/dashboard/feedback': 'TherapistFeedback',
  },
  doctor: {
    '/dashboard/report-issue': 'DoctorReportIssue',
    '/dashboard/promotions': 'DoctorPromotions',
    '/dashboard/fee-offers': 'DoctorFeeOffers',
    '/dashboard/feedback': 'DoctorFeedback',
    '/dashboard/messages':      'DoctorMessages',
    '/dashboard/video':         'DoctorVideo',
    '/dashboard/appointments':  'DoctorAppointments',
    '/dashboard/prescriptions': 'DoctorPrescriptions',
    '/dashboard/diagnostic':    'DoctorDiagnosticResults',
    '/dashboard/ai-assistant':  'DoctorAiAssistant',
    '/dashboard/check-ins':     'DoctorCheckIns',
    '/dashboard/prescription-requests': 'DoctorRxRequests',
    '/dashboard/transfers': 'DoctorTransfers',
    '/dashboard/referrals': 'DoctorReferrals',
    '/dashboard/earnings': 'DoctorEarnings',
    '/dashboard/notes': 'DoctorNotes',
    '/dashboard/community-moderation': 'DoctorCommunityModeration',
    '/dashboard/diagnostic-results': 'DoctorDiagnosticResults',
    '/dashboard/settings': 'DoctorSettings',
    '/dashboard/diagnostics': 'DoctorDiagnosticResults',
    '/dashboard/schedule': 'DoctorAppointments',
    '/dashboard/patients': 'DoctorPatients',
    '/dashboard/preauth': 'DoctorPreauth',
  },
  pharmacy: {
    '/dashboard/formulary':     'PharmacyFormulary',
    '/dashboard/prescriptions': 'PharmacyPrescriptions',
    '/dashboard/insurance-claims': 'PharmacyInsuranceClaims',
    '/dashboard/preauth': 'PharmacyPreauth',
    '/dashboard/reports': 'PharmacyReports',
    '/dashboard/report-issue': 'PharmacyReportIssue',
    '/dashboard/settings': 'PharmacySettings',
  },
  branch: {
    '/dashboard/prescriptions': 'BranchPrescriptions',
    '/dashboard/transfers': 'BranchTransfers',
    '/dashboard/insurance-claims': 'BranchInsuranceClaims',
    '/dashboard/preauth': 'BranchPreauth',
    '/dashboard/reports': 'BranchReports',
    '/dashboard/report-issue': 'BranchReportIssue',
    '/dashboard/settings': 'BranchSettings',
  },
  lab: {
    '/dashboard/orders': 'LabOrders',
    '/dashboard/diagnostics': 'LabOrders',
    '/dashboard/results': 'LabResults',
    '/dashboard/insurance-claims': 'LabInsuranceClaims',
    '/dashboard/preauth': 'LabPreauth',
    '/dashboard/reports': 'LabReports',
    '/dashboard/report-issue': 'LabReportIssue',
    '/dashboard/settings': 'LabSettings',
  },
  lab_branch: {
    '/dashboard/orders': 'LabBranchOrders',
    '/dashboard/diagnostics': 'LabBranchOrders',
    '/dashboard/results': 'LabBranchResults',
    '/dashboard/insurance-claims': 'LabBranchInsuranceClaims',
    '/dashboard/preauth': 'LabBranchPreauth',
    '/dashboard/reports': 'LabBranchReports',
    '/dashboard/report-issue': 'LabBranchReportIssue',
    '/dashboard/settings': 'LabBranchSettings',
  },
  scan: {
    '/dashboard/orders': 'ScanOrders',
    '/dashboard/diagnostics': 'ScanOrders',
    '/dashboard/results': 'ScanResults',
    '/dashboard/insurance-claims': 'ScanInsuranceClaims',
    '/dashboard/preauth': 'ScanPreauth',
    '/dashboard/reports': 'ScanReports',
    '/dashboard/report-issue': 'ScanReportIssue',
    '/dashboard/settings': 'ScanSettings',
  },
  homecare_nurse: {
    '/dashboard/bookings': 'NurseBookings',
    '/dashboard/settings': 'NurseAccount',
  },
  scan_branch: {
    '/dashboard/orders': 'ScanBranchOrders',
    '/dashboard/diagnostics': 'ScanBranchOrders',
    '/dashboard/results': 'ScanBranchResults',
    '/dashboard/insurance-claims': 'ScanBranchInsuranceClaims',
    '/dashboard/preauth': 'ScanBranchPreauth',
    '/dashboard/reports': 'ScanBranchReports',
    '/dashboard/report-issue': 'ScanBranchReportIssue',
    '/dashboard/settings': 'ScanBranchSettings',
  },
};

/** Where a bare "/dashboard" link — "just open the app" — should land. */
const ROOT_SCREEN = {
  therapy:   'Home',
  medical:   'MedicalHome',
  therapist: 'TherapistHome',
  doctor:    'DoctorHome',
  pharmacy: 'PharmacyHome',
  branch: 'BranchHome',
  lab: 'LabHome',
  lab_branch: 'LabBranchHome',
  scan: 'ScanHome',
  scan_branch: 'ScanBranchHome',
  homecare_nurse: 'NurseDashboard',
  homecare: 'HomeCareHome',
};

/**
 * The root Stack screen that hosts each role's drawer.
 *
 * Every screen in the tables above lives inside a drawer nested under one of
 * these, and React Navigation will not resolve a nested route by bare name from
 * the root — the navigation has to name the parent and pass the child through
 * `{ screen }`, or it silently does nothing.
 */
const ROOT_STACK = {
  therapy:   'Main',
  medical:   'MedicalMain',
  therapist: 'TherapistMain',
  doctor:    'DoctorMain',
  pharmacy: 'PharmacyMain',
  branch: 'BranchMain',
  lab: 'LabMain',
  lab_branch: 'LabBranchMain',
  scan: 'ScanMain',
  scan_branch: 'ScanBranchMain',
  homecare_nurse: 'HomeCareNurseMain',
  homecare: 'HomeCareFlow',
};

export function stackForIntent(userIntent) {
  return ROOT_STACK[userIntent] || null;
}

/** The notification list for each role — the honest fallback. */
const NOTIFICATIONS_SCREEN = {
  therapy:   'Notifications',
  medical:   'MedicalNotifications',
  therapist: 'TherapistNotifications',
  doctor:    'DoctorNotifications',
  pharmacy: 'PharmacyNotifications',
  branch: 'BranchNotifications',
  lab: 'LabNotifications',
  lab_branch: 'LabBranchNotifications',
  scan: 'ScanNotifications',
  scan_branch: 'ScanBranchNotifications',
};

/**
 * Resolve a notification into a screen name.
 *
 * @returns the screen name, or null for an unknown role.
 */
export function screenForNotification(link, userIntent) {
  const table = ROUTES[userIntent];
  // The home care navigators have no list screen; their home is the closest thing.
  const fallback = NOTIFICATIONS_SCREEN[userIntent] || (userIntent?.startsWith('homecare') ? ROOT_SCREEN[userIntent] : null);
  if (!table) return fallback;

  const path = String(link || '').split('?')[0].replace(/\/+$/, '');
  if (!path) return fallback;
  if (path === '/dashboard') return ROOT_SCREEN[userIntent] || fallback;

  // Longest prefix wins.
  const match = Object.keys(table)
    .filter((prefix) => path === prefix || path.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];

  return match ? table[match] : fallback;
}

/**
 * Where a tapped push goes: { stack, screen, params }, or null to just open the app.
 *
 * A ringing call has no screen of its own: IncomingCallMobile rings over whatever is open.
 */
export function targetForPush(data, userIntent) {
  if (!data || data.test || data.eventType === 'call.incoming') return null;
  // Any patient can book home care, whichever dashboard they use.
  const visit = /^\/home-care\/booking\/([\w-]+)/.exec(String(data.link || ''));
  if (visit) return { stack: 'HomeCareFlow', screen: 'HomeCareBookingStatus', params: { bookingId: visit[1] } };
  const stack = stackForIntent(userIntent);
  const screen = screenForNotification(data.link, userIntent);
  return stack && screen ? { stack, screen } : null;
}

/**
 * The page behind a notice, for the "Open" button in the notification list.
 * Null when there is nowhere better to go than the list itself.
 */
export function pageBehindNotice(link, listScreen) {
  const role = Object.keys(NOTIFICATIONS_SCREEN).find((k) => NOTIFICATIONS_SCREEN[k] === listScreen);
  const screen = role ? screenForNotification(link, role) : null;
  return screen && screen !== listScreen ? screen : null;
}
