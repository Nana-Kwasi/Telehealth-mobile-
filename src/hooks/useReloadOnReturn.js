import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Drawer screens stay mounted, so a home that loads once shows old numbers
 * after someone books or saves something elsewhere. This reloads it, without
 * the loading screen, each time the person comes back to it.
 */
export default function useReloadOnReturn(reload) {
  const latest = useRef(reload);
  latest.current = reload;
  const opened = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!opened.current) { opened.current = true; return; } // the first load is the screen's own
    latest.current?.();
  }, []));
}
