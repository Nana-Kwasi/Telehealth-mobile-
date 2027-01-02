import { api } from '../services/apiClient';

const LOCATION_KEYS = [
  'country', 'city', 'area', 'region', 'street',
  'ghanaDigitalAddress', 'latitude', 'longitude',
  'formattedAddress', 'address',
];

export function mergeLocationProfile(...sources) {
  const filtered = sources.filter(Boolean);
  const out = Object.assign({}, ...filtered);
  for (const key of LOCATION_KEYS) {
    for (const src of filtered) {
      const v = src[key];
      if (v != null && v !== '') { out[key] = v; break; }
    }
  }
  out.locationMeta = Object.assign({}, ...filtered.map((s) => s.locationMeta || {}));
  // A plain address is kept whole: spreading text gave { 0: 'A', 1: 'c', … }.
  out.location = Object.assign({}, ...filtered.map((s) => (s.location && typeof s.location === 'object' ? s.location : {})));
  const text = filtered.map((s) => s.location).find((l) => typeof l === 'string' && l.trim());
  if (!out.address && text) out.address = text;
  // Where the person is now: the newest one any source knows of.
  const live = filtered.map((s) => s.currentLocation || s.metadata?.currentLocation).filter(Boolean)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
  if (live) out.currentLocation = live;
  return out;
}

export async function fetchAuthLocationProfile(uid) {
  if (!uid) return null;
  try {
    return await api(`/api/v1/patients/${uid}`);
  } catch {
    return null;
  }
}
