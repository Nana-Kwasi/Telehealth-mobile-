import { coordinate } from '../utils/coordinate';
import { useEffect, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../services/apiClient';
import useAddressAutofillMobile from '../hooks/useAddressAutofillMobile';

function roleEndpoint(role, id) {
  if (!id) return null;
  if (role === 'doctor') return `/api/v1/doctors/${id}`;
  if (role === 'therapist' || role === 'admin') return `/api/v1/therapists/${id}`;
  if (role === 'homecare_nurse') return `/api/v1/homecare/nurses/${id}`;
  return `/api/v1/patients/${id}`;
}

const CENTRES = { pharmacy: 'pharmacies', branch_user: 'pharmacyBranches', lab: 'labs', lab_branch: 'labBranches', scan: 'scanCenters', scan_center: 'scanCenters', scan_branch: 'scanBranches' };

function roleTarget(role, profile) {
  const centre = CENTRES[role];
  if (centre) {
    const id = (/Branches$/.test(centre) ? profile?.branchId : profile?.organizationId) || profile?.id;
    // A centre's address came with the profile; it is only filled in when empty.
    return id ? { id, endpoint: `/api/v1/entity-operations/${centre}/${id}/location`, known: profile } : null;
  }
  const id = profile?.id || null;
  if (!id) return null;
  return { endpoint: roleEndpoint(role, id), id };
}

function hasLocationData(data) {
  if (!data) return false;
  const lat = coordinate(data?.latitude ?? data?.locationMeta?.latitude ?? data?.location?.latitude) ?? NaN;
  const lng = coordinate(data?.longitude ?? data?.locationMeta?.longitude ?? data?.location?.longitude) ?? NaN;
  if (Number.isFinite(lat) && Number.isFinite(lng)) return true;
  return !!(data?.country || data?.city || data?.area || data?.region || data?.street);
}

/**
 * Silent location gate. On login it auto-detects the user's current location
 * (once) and saves it to their profile — no modal, no manual step, no repeated
 * prompts. If the user already has a saved location, or detection isn't
 * available (permission denied), it simply does nothing. Users can still edit
 * their address manually from the Profile screen.
 */
export default function DashboardLocationGateMobile({ role, profile, active = false }) {
  const { detectAddress } = useAddressAutofillMobile();
  const target = useMemo(() => roleTarget(role, profile), [role, profile]);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!active || !target || ranRef.current) return;
    ranRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const doneKey = `loc.autosaved.${target.id}`;
        if (await AsyncStorage.getItem(doneKey)) return; // already auto-saved this account

        const data = target.known || (target.endpoint ? await api(target.endpoint).catch(() => null) : null) || {};
        if (hasLocationData(data)) { await AsyncStorage.setItem(doneKey, '1'); return; }

        // No location yet — detect the current location and save it silently.
        detectAddress(async (loc) => {
          if (cancelled || !loc) return;
          const latitude = coordinate(loc.latitude);
          const longitude = coordinate(loc.longitude);
          if (latitude == null && !loc.city && !loc.country) return; // nothing usable
          try {
            await api(target.endpoint, {
              method: 'PATCH',
              body: {
                country: loc.countryCode || loc.country || null,
                city: loc.city || null,
                region: loc.region || null,
                // Patients can read a clinician's record: the town is enough, never the street or the exact spot.
                ...(['doctor', 'therapist'].includes(role) ? {} : { area: loc.area || null, street: loc.street || null, latitude, longitude }),
              },
            });
            await AsyncStorage.setItem(doneKey, '1');
          } catch { /* best-effort; user can set it manually in Profile */ }
        });
      } catch { /* ignore */ }
    })();

    return () => { cancelled = true; };
  }, [active, target, detectAddress]);

  return null; // never renders UI
}
