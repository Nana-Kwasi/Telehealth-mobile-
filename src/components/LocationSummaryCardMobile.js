import { coordinate } from '../utils/coordinate';
import React, { useState } from 'react';
import { useLiveProfile } from '../utils/locationBus';
import { refreshCurrentLocation } from '../services/liveLocation';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

// The last part of a one-line address, when it reads like a country.
function countryFromAddress(address = '') {
  const tail = String(address || '').split(',').map((t) => t.trim()).filter(Boolean).pop() || '';
  return /^[A-Za-z][A-Za-z .'-]{2,}$/.test(tail) ? tail : '';
}

/**
 * Where the person is now, when that is known. It wins over the address on file,
 * which used to hide it. A centre (organizationId) is always at its own address.
 */
function livePlace(src) {
  if (src.organizationId) return null;
  const c = [src.currentLocation, src.metadata?.currentLocation].filter(Boolean)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .find((p) => p.city || p.area || p.country || p.address);
  if (!c) return null;
  return {
    country: c.country || countryFromAddress(c.address), city: c.city || '', area: c.area || '', region: c.region || '', street: c.street || '',
    address: String(c.address || '').trim(), ghanaDigitalAddress: c.ghanaDigitalAddress || '',
    latitude: coordinate(c.latitude), longitude: coordinate(c.longitude), live: !c.manual,
  };
}

// Exported so the weather card resolves the patient's coordinates from exactly
// the same precedence rules this card displays.
export function pickLocation(profile = {}) {
  const src = profile || {};
  const live = livePlace(src);
  if (live) return live;
  const locationMeta = src.locationMeta || {};
  // `location` may be a structured object OR a plain address string (staff/doctor
  // profiles store a string). Live coords captured on app open land in
  // `currentLocation` (or `metadata.currentLocation`).
  const location = (src.location && typeof src.location === 'object') ? src.location : {};
  const locationStr = (typeof src.location === 'string') ? src.location.trim() : '';
  const current = src.currentLocation || src.metadata?.currentLocation || {};
  const country = src.country || locationMeta.country || location.country || countryFromAddress(src.address || location.address || src.formattedAddress || locationStr);
  const city = src.city || locationMeta.city || location.city || '';
  const area = src.area || locationMeta.area || location.area || '';
  const region = src.region || locationMeta.region || location.region || '';
  const street = src.street || locationMeta.street || location.street || '';
  const rawAddress = String(
    src.address || location.address || src.formattedAddress || current.address || locationStr || '',
  ).trim();
  const codeMatch = rawAddress.match(/\b[A-Z]{2}-\d{3}-\d{4}\b/i);
  const ghanaDigitalAddress = src.ghanaDigitalAddress || locationMeta.ghanaDigitalAddress || location.ghanaDigitalAddress || (codeMatch ? codeMatch[0].toUpperCase() : '');
  const latitude = coordinate(src.latitude ?? locationMeta.latitude ?? location.latitude ?? current.latitude) ?? NaN;
  const longitude = coordinate(src.longitude ?? locationMeta.longitude ?? location.longitude ?? current.longitude) ?? NaN;
  return {
    country,
    city,
    area,
    region,
    street,
    address: rawAddress,
    ghanaDigitalAddress,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
  };
}

function normalizeCountryCode(country = '') {
  const raw = String(country || '').trim();
  if (!raw) return '';
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const table = {
    ghana: 'GH',
    nigeria: 'NG',
    kenya: 'KE',
    uganda: 'UG',
    rwanda: 'RW',
    tanzania: 'TZ',
    southafrica: 'ZA',
    unitedstates: 'US',
    usa: 'US',
    unitedkingdom: 'GB',
    uk: 'GB',
    canada: 'CA',
    india: 'IN',
    australia: 'AU',
    germany: 'DE',
    france: 'FR',
    italy: 'IT',
    spain: 'ES',
  };
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  return table[key] || '';
}

export function flagFromCountry(country = '') {
  const cc = normalizeCountryCode(country);
  if (!cc) return '🏳️';
  const points = [...cc].map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...points);
}

const NAMES = { GH: 'Ghana', NG: 'Nigeria', KE: 'Kenya', UG: 'Uganda', RW: 'Rwanda', TZ: 'Tanzania', ZA: 'South Africa', US: 'United States', GB: 'United Kingdom', CA: 'Canada', IN: 'India', AU: 'Australia', DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain' };

/**
 * Where the person is, kept current by itself. "Refresh" looks again on the spot;
 * "Edit address" opens their settings. A centre shows its own fixed address.
 */
export default function LocationSummaryCardMobile({ profile, onEdit, embedded = false, style }) {
  const shown = useLiveProfile(profile) || {};
  const [note, setNote] = useState('');
  const [looking, setLooking] = useState(false);
  const centre = Boolean(shown.organizationId);
  const loc = pickLocation(shown);
  const raw = (loc.address || '').trim();
  const line = [loc.area || loc.street, loc.city].filter(Boolean).join(', ')
    || (/^[A-Z]{2}-\d{3}-\d{4}$/i.test(raw) ? '' : raw) || loc.region || loc.ghanaDigitalAddress || '';
  const known = Boolean(line || loc.country || (loc.latitude != null && loc.longitude != null));
  const [badge, badgeStyle, badgeText] = !known ? ['Not set', s.badgeMissing, s.badgeTextMissing] : loc.live ? ['Live', s.badgeOk, s.badgeTextOk] : ['Saved', s.badgeSaved, s.badgeTextSaved];

  const refresh = async () => {
    setLooking(true); setNote('');
    const { place, reason } = await refreshCurrentLocation().catch(() => ({ reason: 'unavailable' }));
    setLooking(false);
    if (!place) setNote(reason === 'blocked' ? 'Location is switched off for NessaHub. Turn it on in your phone settings.' : 'Your location could not be found. Try again near a window.');
  };

  return (
    <View style={[s.card, embedded && s.cardEmbedded, style]}>
      <View style={s.header}>
        <View style={s.flagCircle}><Text style={s.flagText}>{flagFromCountry(loc.country)}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={s.countryText} numberOfLines={1}>{line || NAMES[String(loc.country).toUpperCase()] || loc.country || (centre ? 'Address not added' : 'Finding your location')}</Text>
          {line && loc.country ? <Text style={s.line} numberOfLines={1}>{NAMES[String(loc.country).toUpperCase()] || loc.country}</Text> : null}
        </View>
        <View style={[s.badge, badgeStyle]}><Text style={[s.badgeText, badgeText]}>{badge}</Text></View>
      </View>
      {note ? <Text style={s.note}>{note}</Text> : null}
      <View style={s.links}>
        {centre ? null : (
          <TouchableOpacity onPress={refresh} disabled={looking} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh my location"><Text style={s.cta}>{looking ? 'Looking…' : 'Refresh'}</Text></TouchableOpacity>
        )}
        {onEdit ? <TouchableOpacity onPress={onEdit} hitSlop={8} accessibilityRole="button"><Text style={s.cta}>Edit address</Text></TouchableOpacity> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, marginBottom: 8, borderRadius: 18, borderWidth: 1, borderColor: '#e3eaf3', backgroundColor: '#ffffff', padding: 13 },
  cardEmbedded: { marginTop: 12, marginBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flagCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#f1f5fa', alignItems: 'center', justifyContent: 'center' },
  flagText: { fontSize: 19, lineHeight: 23 },
  countryText: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  line: { fontSize: 12.5, color: '#475569', marginTop: 1 },
  badge: { borderRadius: 8, paddingVertical: 4, paddingHorizontal: 9 },
  badgeOk: { backgroundColor: '#dcfce7' }, badgeSaved: { backgroundColor: '#e8f1fb' }, badgeMissing: { backgroundColor: '#fdf2dc' },
  badgeText: { fontSize: 11.5, fontWeight: '700' },
  badgeTextOk: { color: '#166534' }, badgeTextSaved: { color: '#14508c' }, badgeTextMissing: { color: '#8a4b09' },
  note: { marginTop: 8, fontSize: 12.5, lineHeight: 17, color: '#8a4b09' },
  links: { flexDirection: 'row', gap: 20, marginTop: 9, paddingLeft: 44 },
  cta: { fontSize: 13, color: '#1d5fa8', fontWeight: '700' },
});
