import { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';
import { NavigationRouteContext } from '@react-navigation/native';
import { ZC, zcStyles } from './zencare';

/**
 * NessaHub green for the therapy CLIENT's pages.
 *
 * Some pages are shared with the medical patient, doctor and therapist, who
 * keep their own colours. Such a page asks whether it is being shown to a
 * therapy client and, only then, uses the green tokens and `toGreen(styles)`.
 */
export const GREEN = '#2f7d43';

const SWAP = {
  // violet
  '#5046bd': GREEN, '#3f3796': '#1d4a2c', '#4a41b0': GREEN, '#7870e8': '#4fa565', '#4f46e5': GREEN,
  '#eceaf2': '#f5f5f5', '#e6e3ee': '#f5f5f5', '#f8f7ff': '#f4faf5', '#eef2ff': '#eef8f0', '#2a3ea8': '#1d4a2c',
  // blue, on the pages that were blue for everyone
  '#1e6bb8': GREEN, '#155a9c': '#1d4a2c', '#e8f1fb': '#eef8f0', '#f0f6fc': '#f5f5f5',
  '#2563eb': GREEN, '#1d4ed8': GREEN, '#eff6ff': '#eef8f0', '#dbeafe': '#d8efdd',
};

const swap = (v) => {
  if (typeof v !== 'string') return v;
  return SWAP[v.toLowerCase()]
    || v.replace(/rgba\(\s*(80,\s*70,\s*189|95,\s*84,\s*214|120,\s*112,\s*232)/, 'rgba(47,125,67');
};

/** The same styles with violet and blue turned to green. */
export const toGreen = (styles) => StyleSheet.create(Object.fromEntries(
  Object.entries(styles).map(([k, rule]) => [
    k, Object.fromEntries(Object.entries(StyleSheet.flatten(rule)).map(([p, v]) => [p, swap(v)])),
  ]),
));

/** The same colour tokens, green. */
export const greenTokens = (tokens) => Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, swap(v)]));

export const ZC_GREEN = greenTokens(ZC);
export const zcGreenStyles = toGreen(zcStyles);

/** True inside a shared page that is being shown to a therapy client or a therapist. */
export const GreenContext = createContext(false);
export const useGreen = () => {
  const forClient = useContext(GreenContext);
  const route = useContext(NavigationRouteContext);
  return forClient || String(route?.name || '').startsWith('Therapist');
};
