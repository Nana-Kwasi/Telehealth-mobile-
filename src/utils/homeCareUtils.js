import { BOOKING_STATUS, CARE_TYPES } from '../constants/homeCareConstants';
import { toDateSafe } from './dateDisplay';

export function maskPatientName(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Patient';
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

export function formatGhs(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '—';
  return `GHS ${n.toLocaleString()}`;
}

export function feeForDuration(nurse, durationType) {
  const fees = nurse?.fees || {};
  if (durationType === 'weekly') return { amount: fees.weekly, label: 'per week' };
  if (durationType === 'monthly') return { amount: fees.monthly, label: 'per month' };
  if (durationType === 'yearly') {
    const y = fees.yearly;
    if (y != null && Number(y) > 0) return { amount: y, label: 'per year' };
    const m = Number(fees.monthly) || 0;
    return { amount: m * 12, label: 'per year (est. from monthly)' };
  }
  return { amount: fees.daily, label: 'per visit' };
}

export function nursePresenceLabel(presenceStatus) {
  if (presenceStatus === 'online') return 'Available';
  if (presenceStatus === 'busy') return 'On assignment';
  return 'Offline';
}

export function nurseIsBookable(nurse) {
  if (!nurse) return false;
  if (nurse.accountStatus !== 'approved') return false;
  if (nurse.presenceStatus === 'offline') return false;
  return !licenceExpired(nurse);
}

/** The licence is good through its last day. The server applies the same rule. */
export function licenceExpired(nurse) {
  const day = String(nurse?.licenseExpiryDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day < new Date().toISOString().slice(0, 10);
}

export function formatProfileLocation(data) {
  if (!data) return '';
  const m = data.locationMeta || data.location || {};
  const parts = [data.area || m.area, data.city || m.city, data.region || m.region, data.street || m.street]
    .filter(Boolean);
  const unique = [...new Set(parts)];
  if (unique.length) return unique.join(', ');
  if (data.ghanaDigitalAddress) return data.ghanaDigitalAddress;
  if (data.country || m.country) return data.country || m.country;
  return '';
}

export function resolvePatientDisplayName(authData, clientData, firebaseUser) {
  return (
    authData?.name
    || clientData?.clientName
    || clientData?.displayName
    || clientData?.name
    || firebaseUser?.displayName
    || ''
  ).trim();
}

export function bookingStatusTone(status) {
  const map = {
    [BOOKING_STATUS.PENDING]: { bg: '#fef3c7', text: '#b45309' },
    [BOOKING_STATUS.ACCEPTED]: { bg: '#d1fae5', text: '#047857' },
    [BOOKING_STATUS.DECLINED]: { bg: '#fee2e2', text: '#b91c1c' },
    [BOOKING_STATUS.EN_ROUTE]: { bg: '#e0f2fe', text: '#0369a1' },
    [BOOKING_STATUS.ARRIVED]: { bg: '#e0f2fe', text: '#0369a1' },
    [BOOKING_STATUS.IN_PROGRESS]: { bg: '#ccfbf1', text: '#0f766e' },
    [BOOKING_STATUS.ONGOING]: { bg: '#ccfbf1', text: '#0f766e' },
    [BOOKING_STATUS.COMPLETED]: { bg: '#f1f5f9', text: '#475569' },
    [BOOKING_STATUS.CANCELLED]: { bg: '#f1f5f9', text: '#64748b' },
  };
  return map[status] || { bg: '#f1f5f9', text: '#64748b' };
}

export function statusLabel(status) {
  const map = {
    [BOOKING_STATUS.PENDING]: 'Pending',
    [BOOKING_STATUS.ACCEPTED]: 'Accepted',
    [BOOKING_STATUS.DECLINED]: 'Declined',
    [BOOKING_STATUS.EN_ROUTE]: 'En route',
    [BOOKING_STATUS.ARRIVED]: 'Arrived',
    [BOOKING_STATUS.IN_PROGRESS]: 'In progress',
    [BOOKING_STATUS.ONGOING]: 'Ongoing',
    [BOOKING_STATUS.COMPLETED]: 'Completed',
    [BOOKING_STATUS.CANCELLED]: 'Cancelled',
  };
  return map[status] || status;
}

export function contactRevealed(booking) {
  return ['accepted', 'en_route', 'arrived', 'in_progress', 'ongoing', 'completed'].includes(booking?.status);
}

export function isValidEmergencyPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 8;
}

const ACTIVE_DASH_RANK = {
  [BOOKING_STATUS.ONGOING]: 60,
  [BOOKING_STATUS.IN_PROGRESS]: 55,
  [BOOKING_STATUS.ARRIVED]: 50,
  [BOOKING_STATUS.EN_ROUTE]: 45,
  [BOOKING_STATUS.ACCEPTED]: 30,
  [BOOKING_STATUS.PENDING]: 10,
};

function bookingDashScore(booking) {
  const tier = ACTIVE_DASH_RANK[booking.status] ?? 0;
  const ts = Math.max(...[booking.updatedAt, booking.createdAt].map((v) => (toDateSafe(v)?.getTime() || 0) / 1000));
  return tier * 1e12 + ts;
}

/** Every active booking, the most advanced first. A second one with the same nurse is shown too. */
export function sortActivePatientBookings(bookings) {
  return [...bookings].sort((a, b) => bookingDashScore(b) - bookingDashScore(a));
}

/** "GHS 150 per visit", or only the words when no amount is set (an emergency). */
export function bookingFeeText(booking) {
  const amount = Number(booking?.referenceFeeAmount);
  return [amount > 0 ? formatGhs(amount) : '', booking?.referenceFeeLabel || ''].filter(Boolean).join(' ') || 'Agreed with nurse';
}

/** "wound" is what is stored; people read "Wound dressing". */
export function careTypeLabel(value) {
  return CARE_TYPES.find((c) => c.value === value)?.label || value || 'Home visit';
}
