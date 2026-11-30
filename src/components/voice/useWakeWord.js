import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import VoiceIoIos from '../../../modules/voice-io';
import NessaWakeAndroid from '../../../modules/nessa-wake';

// iOS: part of the VoiceIo module (on-device Apple speech). Android: its own module.
const VoiceIo = Platform.OS === 'ios' ? VoiceIoIos : NessaWakeAndroid;

/*
 * "Hi Nessa" on the patient dashboards (medical and therapy Home).
 *
 * iOS listens on the device only (Apple's on-device recogniser, see
 * WakeListener.swift). Android uses the phone's on-device recogniser where it
 * has one (Android 13+), otherwise the system recogniser with "prefer offline"
 * (modules/nessa-wake). Nothing reaches NessaHub until the phrase is heard and
 * the assistant opens. It runs only while the dashboard is on screen, the app
 * is in the foreground and the assistant is closed, and can be switched off
 * from the assistant's + menu. iOS shows its microphone dot while it listens.
 */
const KEY = 'nessa.wakeWord';

export async function wakeWordEnabled() {
  try { return (await AsyncStorage.getItem(KEY)) !== 'off'; } catch { return true; }
}
export async function setWakeWordEnabled(on) {
  try { await AsyncStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
}
export const wakeWordSupported = () => {
  try { return !!VoiceIo?.wakeSupported?.(); } catch { return false; }
};

export default function useWakeWord({ active, onWake }) {
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [enabled, setEnabled] = useState(false);
  const cb = useRef(onWake);
  cb.current = onWake;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);

  // Re-read the setting whenever listening could start (it may have been changed in the assistant).
  useEffect(() => {
    if (active) wakeWordEnabled().then(setEnabled);
  }, [active]);

  useEffect(() => {
    if (!VoiceIo || !wakeWordSupported() || !active || !appActive || !enabled) return undefined;
    let stopped = false;
    const sub = VoiceIo.addListener?.('onWake', (e) => { if (!stopped) cb.current?.(String(e?.text || '').trim()); });
    (async () => {
      try {
        const r = await VoiceIo.requestWakePermission();
        const ok = r === true || r?.granted === true; // Android answers with a permission object
        if (ok && !stopped) await VoiceIo.startWake();
      } catch { /* microphone busy or not allowed: the button still works */ }
    })();
    return () => {
      stopped = true;
      sub?.remove?.();
      VoiceIo.stopWake?.().catch?.(() => {});
    };
  }, [active, appActive, enabled]);

  return { listening: !!VoiceIo && wakeWordSupported() && active && appActive && enabled };
}
