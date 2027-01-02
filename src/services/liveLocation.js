// ─── Live Location ───────────────────────────────────────────────────────────
// Keeps the signed-in person's location current while the app is open, with
// nothing for them to press. Same rules as the web services/liveLocation.js:
// every dashboard shows a new place at once, and it is saved to their account.
//
// A pharmacy, lab or scan centre is a building: its address never follows the
// phone of whoever is signed in. Only its Settings screen changes it.
//
// Every save is best-effort: a refused permission keeps the last known place.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { api, getStoredNurseId, getStoredRole, getStoredToken, getStoredUserId } from './apiClient';
import { describePlaceMobile, getCurrentLocationMobile } from './homeCareGeoService';
import { forgetLocation, publishLocation } from '../utils/locationBus';
import { coordinate } from '../utils/coordinate';

/** Smaller moves than this are GPS drift or a walk round the building. */
const MOVED_KM = 0.25;
/** A typed address is kept until its owner really goes somewhere else. */
const MOVED_FROM_TYPED_KM = 1;
const MIN_SAVE_GAP_MS = 30_000;
/** iPhones pause a watch once the phone lies still and may never wake it, so the place is also asked for. */
const LOOK_EVERY_MS = 60_000;
const CENTRES = ['pharmacy', 'branch_user', 'lab', 'lab_branch', 'scan', 'scan_branch', 'scan_center'];

let busy = false;
let lastSavedAt = 0;
let lastFix = null;

const storedProfile = async () => { try { return JSON.parse((await AsyncStorage.getItem('userProfile')) || '{}') || {}; } catch { return {}; } };

export async function isCentreAccount() {
  const [role, profile] = await Promise.all([getStoredRole(), storedProfile()]);
  return Boolean(profile.organizationId) || CENTRES.includes(String(role || '').toLowerCase());
}

function km(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const x = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

/** Is this fix somewhere new, compared with the place already shown? */
export function hasMoved(fix, place) {
  if (!place) return true;
  const typed = Boolean(place.manual);
  const lat = coordinate(typed ? place.deviceLatitude ?? place.latitude : place.latitude);
  const lng = coordinate(typed ? place.deviceLongitude ?? place.longitude : place.longitude);
  if (lat == null || lng == null) return true;
  // Older saves kept one line of text and no town; fill those in once.
  if (!typed && !place.city && !place.area) return true;
  return km(lat, lng, fix.latitude, fix.longitude) > Math.max(typed ? MOVED_FROM_TYPED_KM : MOVED_KM, (fix.accuracy || 0) / 1000);
}

async function saveRoleRecord(uid, role, place, fix) {
  const address = place.address || null;
  const point = { latitude: place.latitude, longitude: place.longitude };
  // A doctor's record is public and holds the work address, so it never follows their device.
  if (role === 'homecare_nurse') {
    // The server drops a fix that is older or coarser than what it has.
    await api(`/api/v1/homecare/nurses/${(await getStoredNurseId()) || uid}/location`, {
      method: 'PATCH',
      body: { ...point, ...(fix.accuracy != null ? { accuracy: fix.accuracy } : {}), ...(fix.gpsTimestamp ? { gpsTimestamp: fix.gpsTimestamp } : {}) },
    });
  } else if (role === 'patient' || role === 'client') {
    await api(`/api/v1/patients/${uid}`, { method: 'PATCH', body: { ...(address ? { location: address } : {}), ...point } });
  }
}

let retry = null;
/** A move seen too soon after the last save is looked at again, not forgotten: no further fix may come. */
function lookAgain(run) {
  clearTimeout(retry);
  retry = setTimeout(run, Math.max(1000, MIN_SAVE_GAP_MS - (Date.now() - lastSavedAt) + 500));
}

const toFix = (pos) => ({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null, gpsTimestamp: new Date(pos.timestamp).toISOString() });

async function onFix(fix, { force = false } = {}) {
  lastFix = fix;
  const again = () => lookAgain(() => { if (lastFix === fix) onFix(fix).catch(() => {}); });
  if (busy) { again(); return null; }
  busy = true;
  try {
    const uid = await getStoredUserId();
    if (!(await getStoredToken()) || !uid || await isCentreAccount()) return null;
    if (!force) {
      const p = await storedProfile();
      const [a, b] = [p.currentLocation, p.metadata?.currentLocation];
      const shown = a && b ? (String(a.updatedAt || '') >= String(b.updatedAt || '') ? a : b) : a || b;
      if (!hasMoved(fix, shown)) return null;
      if (Date.now() - lastSavedAt < MIN_SAVE_GAP_MS) { again(); return null; }
    }
    lastSavedAt = Date.now();
    const found = await describePlaceMobile(fix.latitude, fix.longitude);
    // Signed out, or someone else signed in, while the address was looked up.
    if ((await getStoredUserId()) !== uid || !(await getStoredToken())) return null;
    const place = {
      latitude: fix.latitude, longitude: fix.longitude,
      address: found?.address || '', country: found?.country || '', city: found?.city || '',
      area: found?.area || '', region: found?.region || '', street: found?.street || '',
      updatedAt: new Date().toISOString(),
    };
    await publishLocation(place);
    await api('/api/v1/auth/me/location', { method: 'PATCH', body: place }).catch(() => {});
    await saveRoleRecord(uid, String((await getStoredRole()) || '').toLowerCase(), place, fix).catch(() => {});
    return place;
  } finally { busy = false; }
}

/** Look once, now: { place } or { reason: 'blocked' | 'unavailable' }, so a button can say why nothing changed. */
export async function refreshCurrentLocation() {
  const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({}));
  if (status !== 'granted') return { reason: 'blocked' };
  const fix = await getCurrentLocationMobile().catch(() => null);
  const place = fix ? await onFix(fix, { force: true }).catch(() => null) : null;
  return place ? { place } : { reason: 'unavailable' };
}

/** Follow the signed-in person until the returned function is called. Rests while the app is in the background. */
function followLocation() {
  let stopped = false;
  let starting = false;
  let sub = null;
  let timer = null;
  const stop = () => { sub?.remove(); sub = null; clearInterval(timer); };
  const look = async () => {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
    if (pos && sub && !stopped) await onFix(toFix(pos)).catch(() => {});
  };
  const start = async () => {
    if (stopped || sub || starting || AppState.currentState !== 'active') return;
    starting = true;
    try {
      if (await isCentreAccount()) return;
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || stopped) return;
      const next = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 150, timeInterval: 30_000 },
        (pos) => { onFix(toFix(pos)).catch(() => {}); },
      );
      if (stopped || AppState.currentState !== 'active') next.remove();
      else { sub = next; clearInterval(timer); timer = setInterval(look, LOOK_EVERY_MS); }
    } catch { /* no signal or location switched off: keep the last known place */ } finally { starting = false; }
  };
  lastSavedAt = 0;
  start();
  const state = AppState.addEventListener('change', (s) => (s === 'active' ? start() : s === 'background' ? stop() : undefined));
  return () => { stopped = true; lastFix = null; clearTimeout(retry); state.remove(); stop(); };
}

const PARTS = ['country', 'city', 'area', 'region', 'street', 'ghanaDigitalAddress', 'latitude', 'longitude'];
const same = (a, b) => PARTS.every((k) => String(a?.[k] ?? '').trim() === String(b?.[k] ?? '').trim());

/**
 * Call after a settings screen saves an address, with what was on file before.
 * Dashboards show it straight away. An unchanged address is left alone: saving a
 * new phone number must not move the person back to an old town.
 */
export async function announceTypedLocation(next, before) {
  if (before && same(next, before)) return;
  const place = {
    ...Object.fromEntries(PARTS.map((k) => [k, next?.[k] ?? ''])), address: next?.address || '',
    latitude: coordinate(next?.latitude), longitude: coordinate(next?.longitude), updatedAt: new Date().toISOString(),
  };
  if (await isCentreAccount()) { await publishLocation(place); return; }
  const typed = { ...place, ...(lastFix ? { deviceLatitude: lastFix.latitude, deviceLongitude: lastFix.longitude } : {}), manual: true };
  await publishLocation(typed);
  await api('/api/v1/auth/me/location', { method: 'PATCH', body: typed }).catch(() => {});
}

let stopCurrent = null;

/** One follower for the whole app, started at every kind of sign-in and when the app opens signed in. */
export function startFollowing() {
  stopCurrent?.();
  stopCurrent = followLocation();
}

export function stopFollowing() {
  stopCurrent?.();
  stopCurrent = null;
  forgetLocation();
}
