import { useContext } from 'react';
import { NavigationRouteContext } from '@react-navigation/native';

/**
 * Screens shared by doctors and therapists sit on smoke white when a therapist
 * opens them (their routes are all named Therapist…), and keep their own
 * background for everyone else.
 */
export default function useTherapistGround() {
  // Null outside a screen (floating panels), so this never throws.
  const name = useContext(NavigationRouteContext)?.name;
  return String(name || '').startsWith('Therapist') ? { backgroundColor: '#f5f5f5' } : null;
}
