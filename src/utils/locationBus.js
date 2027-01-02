import { useEffect, useMemo, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The newest place of the signed-in person, told to every open screen at once.
 * The app's version of the web utils/locationBus.js.
 */
const EVENT = 'locationUpdated';
let latest = null;

/** Called at sign-out and when someone else signs in, so nobody sees another person's place. */
export function forgetLocation() { latest = null; }

function toPatch(place) {
  const { country, city, area, region, street, ghanaDigitalAddress, address, latitude, longitude } = place;
  const parts = { country, city, area, region, street, ghanaDigitalAddress, address, latitude, longitude };
  Object.keys(parts).forEach((k) => { if (parts[k] === undefined) delete parts[k]; });
  return { ...parts, locationMeta: parts, currentLocation: { ...place, updatedAt: place.updatedAt || new Date().toISOString() } };
}

export async function publishLocation(place) {
  latest = toPatch(place);
  DeviceEventEmitter.emit(EVENT, latest.currentLocation);
  try {
    const saved = JSON.parse((await AsyncStorage.getItem('userProfile')) || '{}');
    await AsyncStorage.setItem('userProfile', JSON.stringify({ ...saved, ...latest }));
  } catch { /* the screens already have it; the next sign-in reads it from the server */ }
}

/** The profile with the newest place on it. Every card that shows a place reads it through this. */
export function useLiveProfile(profile) {
  const [patch, setPatch] = useState(latest);
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(EVENT, () => setPatch(latest));
    return () => sub.remove();
  }, []);
  return useMemo(() => (patch ? { ...(profile || {}), ...patch } : profile), [profile, patch]);
}
