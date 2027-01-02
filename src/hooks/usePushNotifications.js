import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  dataOf, markNotificationRead, notificationsChanged, registerForPushNotifications, setOpenScreen,
} from '../services/notificationService';
import { stackForIntent, targetForPush } from '../services/pushRouting';
import { syncPhoneAlerts } from '../services/phoneAlerts';

/** A tap is forgotten after this long, e.g. when the person never signs in. */
const TAP_LIFE = 10 * 60_000;

/**
 * Everything push does while the app runs: opens the right page for a tapped
 * alert, keeps the bells current, and keeps the phone's own reminders in step.
 *
 * A tap can come before the app is ready for it: at a cold start, or when the
 * session ended and the person must sign in first. It is held until their
 * dashboard is on screen. The session is read from storage each time because a
 * sign-in inside the app does not reach the navigator's own state.
 *
 * Returns a function for the navigation container's onReady and onStateChange.
 */
export default function usePushNotifications(navigationRef) {
  const tap = useRef(null);
  const handled = useRef(null);

  const openTap = useCallback(async () => {
    const waiting = tap.current;
    const nav = navigationRef.current;
    if (!waiting || !nav?.isReady?.()) return;
    if (Date.now() - waiting.at > TAP_LIFE) { tap.current = null; return; }

    const [token, uid, intent] = await Promise.all(
      ['th.token', 'th.userId', 'userIntent'].map((k) => AsyncStorage.getItem(k)),
    );
    if (!token || tap.current !== waiting) return;
    const { data } = waiting;
    // Meant for whoever used this phone before.
    if (data.to && data.to !== uid) { tap.current = null; return; }

    const root = nav.getRootState();
    const names = (root?.routes || []).map((r) => r.name);
    if (!names.includes(stackForIntent(intent))) return; // still signing in
    if (names[root.index] === 'VideoCallSession') return; // do not end a call to show a notice

    tap.current = null;
    if (data.notificationId) markNotificationRead(data.notificationId);
    const target = targetForPush(data, intent);
    if (target) nav.navigate(target.stack, { screen: target.screen, params: target.params }, { pop: true });
  }, [navigationRef]);

  useEffect(() => {
    const onTap = (response) => {
      const id = response?.notification?.request?.identifier;
      const date = response?.notification?.date;
      // A cold start delivers the same tap twice. A daily reminder keeps its id, so the date counts too.
      const key = `${id}:${date}`;
      if (!response || handled.current === key) return;
      handled.current = key;
      tap.current = { data: dataOf(response.notification), at: Date.now() };
      Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
      openTap().catch(() => {});
    };
    Notifications.getLastNotificationResponseAsync().then(onTap).catch(() => {});

    const subs = [
      Notifications.addNotificationResponseReceivedListener(onTap),
      Notifications.addNotificationReceivedListener(notificationsChanged),
      AppState.addEventListener('change', (s) => {
        if (s !== 'active') return;
        notificationsChanged();
        syncPhoneAlerts();
      }),
    ];
    if (Platform.OS === 'android') {
      // Google replaces a phone's token now and then; the old one stops working.
      subs.push(Notifications.addPushTokenListener(async (t) => {
        if (t?.data && t.data !== (await AsyncStorage.getItem('nessa.push.token')) && (await AsyncStorage.getItem('th.token'))) {
          registerForPushNotifications();
        }
      }));
    }
    syncPhoneAlerts();
    const timer = setInterval(() => { if (AppState.currentState === 'active') syncPhoneAlerts(); }, 30_000);
    return () => { subs.forEach((s) => s.remove()); clearInterval(timer); };
  }, [openTap]);

  return useCallback(() => {
    setOpenScreen(navigationRef.current?.getCurrentRoute?.()?.name);
    openTap().catch(() => {});
  }, [navigationRef, openTap]);
}
