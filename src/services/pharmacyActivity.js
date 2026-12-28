import { api } from './apiClient';

/**
 * Write one line to the pharmacy's Activity page, as the website does. Best effort: the
 * change itself is already saved. The patient and prescriber are told by the server.
 */
export function logPharmacyChange({ rx, profile, isParent, action, toStatus, note }) {
  if (!rx?.id || !action) return Promise.resolve();
  return api('/api/v1/entity-operations/pharmacy/events', {
    method: 'POST',
    body: {
      rxId: rx.id,
      patientId: rx.patientId || null,
      pharmacyId: rx.pharmacyId || profile?.organizationId || null,
      branchId: isParent ? (rx.branchId || null) : (profile?.id || null),
      actorId: profile?.id || null,
      actorName: isParent ? (profile?.pharmacyName || 'Pharmacy') : (profile?.branchName || 'Branch'),
      actorRole: isParent ? 'PHARMACY' : 'PHARMACY_BRANCH',
      action,
      fromStatus: rx.pharmacyStatus || 'sent',
      toStatus: toStatus || rx.pharmacyStatus || null,
      note: note || '',
    },
  }).catch(() => {});
}
