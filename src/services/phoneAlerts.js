// ─── phoneAlerts ─────────────────────────────────────────────────────────────
// Alerts the phone raises itself, for a phone the server cannot push to: an
// iPhone build without Apple's push permission (it needs a paid Apple developer
// account), or an Android phone without Google services.
//
//  - closed: medicine and appointment reminders are scheduled on the phone;
//  - open:   new notices are looked for every 30 seconds and shown as a banner.
//
// As soon as the server has this phone's push token, all of this stands down,
// so nobody is told twice.

import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, getStoredToken, getStoredUserId } from './apiClient';
import { ensurePushRegistered, fetchNotifications, fetchUnreadCount, hasServerPush, notificationsChanged } from './notificationService';

const PLAN_KEY = 'nessa.localReminders';
const SEEN_KEY = 'nessa.alertsSeen';
const DAY = 86_400_000;
const PLAN_EVERY = 10 * 60_000;
/** iOS keeps at most 64 scheduled notices per app. */
const MAX_PLANNED = 60;

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * What to schedule. Pure, so it can be tested.
 *
 * Several medicines at 08:00 make one alert, and no alert names a medicine or a
 * clinician: they show on a locked phone.
 */
export function planReminders(medicines, appointments, now = new Date()) {
  const plan = [];
  const today = dayOf(now);
  const daily = new Set();
  const dated = new Set();
  for (const m of medicines || []) {
    if (!m?.active || (m.ends_on && String(m.ends_on).slice(0, 10) < today)) continue;
    for (const time of m.times_of_day || []) {
      if (!/^\d\d:\d\d$/.test(time)) continue;
      if (!m.ends_on) { daily.add(time); continue; }
      // A course with an end must stop even if the app is never opened again.
      for (let i = 0; i < 10; i += 1) {
        const [h, min] = time.split(':').map(Number);
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, min);
        if (dayOf(at) > String(m.ends_on).slice(0, 10)) break;
        if (at > now) dated.add(`${dayOf(at)} ${time}`);
      }
    }
  }
  const medicine = { title: 'Medication reminder', body: 'It is time for your medicine. Tap to record it.', link: '/dashboard/my-care', eventType: 'medication.reminder' };
  for (const a of appointments || []) {
    const at = Number(a?.at);
    if (!at) continue;
    for (const [before, title, lead] of [[DAY, 'Your appointment is tomorrow', 'Tomorrow'], [DAY / 24, 'Your appointment starts soon', 'In about an hour']]) {
      if (at - before <= now.getTime()) continue;
      const d = new Date(at);
      plan.push({ at: at - before, title, body: `${lead}, at ${pad(d.getHours())}:${pad(d.getMinutes())}.`, link: '/dashboard/appointments', eventType: 'appointment.reminder' });
    }
  }
  for (const time of [...daily].sort()) plan.push({ daily: time, ...medicine });
  for (const key of [...dated].sort()) {
    const time = key.slice(11);
    if (daily.has(time)) continue;
    const [y, mo, d] = key.slice(0, 10).split('-').map(Number);
    const [h, min] = time.split(':').map(Number);
    plan.push({ at: new Date(y, mo - 1, d, h, min).getTime(), ...medicine });
  }
  return plan.slice(0, MAX_PLANNED);
}

async function schedule(plan, to) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const { DAILY, DATE } = Notifications.SchedulableTriggerInputTypes;
  for (const p of plan) {
    const [hour, minute] = (p.daily || '').split(':').map(Number);
    // eslint-disable-next-line no-await-in-loop
    await Notifications.scheduleNotificationAsync({
      content: { title: p.title, body: p.body, sound: 'default', data: { link: p.link, eventType: p.eventType, to } },
      trigger: p.daily
        ? { type: DAILY, hour, minute, channelId: 'reminders' }
        : { type: DATE, date: new Date(p.at), channelId: 'reminders' },
    });
  }
}

/** Kinds whose words are safe on a lock screen; the rest say only that something is new. */
const PLAIN = /^(message|call|appointment|home_care|support|account|practice|waitlist)/;
/** Shown elsewhere: scheduled above, or by the ringing screen. */
const HANDLED = ['medication.reminder', 'appointment.reminder', 'call.incoming'];

/** Pick the notices worth a banner: unread, new since last time, and recent. */
export function newNotices(list, seen, now = Date.now()) {
  return (list || []).filter((n) => {
    const at = new Date(n.createdAt).getTime();
    return !n.readAt && at > seen && now - at < 10 * 60_000 && !HANDLED.includes(n.eventType);
  }).slice(0, 3);
}

async function showNew(to) {
  if ((await fetchUnreadCount()) === 0) return;
  const list = await fetchNotifications();
  const seen = Number(await AsyncStorage.getItem(SEEN_KEY)) || 0;
  const newest = Math.max(seen, ...list.map((n) => new Date(n.createdAt).getTime() || 0));
  if (newest === seen) return;
  await AsyncStorage.setItem(SEEN_KEY, String(newest));
  notificationsChanged();
  for (const n of newNotices(list, seen).reverse()) {
    const plain = PLAIN.test(n.eventType || '');
    // eslint-disable-next-line no-await-in-loop
    await Notifications.scheduleNotificationAsync({
      content: {
        title: plain ? n.title : 'New update from NessaHub',
        body: plain ? n.body || '' : 'Tap to see it.',
        sound: 'default',
        data: { notificationId: n.id, link: n.link, eventType: n.eventType, to },
      },
      trigger: { channelId: 'updates' },
    });
  }
}

let running = false;
let plannedAt = 0;
let plannedFor = null;
let allowed = true;

/** Called when the app opens or comes back, every 30 seconds while it is open, and after a change. */
export async function syncPhoneAlerts({ force = false } = {}) {
  if (running) return;
  running = true;
  try {
    const [token, uid] = await Promise.all([getStoredToken(), getStoredUserId()]);
    if (!token || !uid) { plannedFor = null; return; }
    const due = force || plannedFor !== uid || Date.now() - plannedAt > PLAN_EVERY;
    if (due && !(await hasServerPush())) await ensurePushRegistered();
    if (await hasServerPush()) {
      if (await AsyncStorage.getItem(PLAN_KEY)) {
        await Notifications.cancelAllScheduledNotificationsAsync();
        await AsyncStorage.removeItem(PLAN_KEY);
      }
      return;
    }
    if ((await Notifications.getPermissionsAsync())?.status !== 'granted') return;

    if (due) {
      // A failed request must leave the reminders already on the phone alone.
      const [prefs, medicines, appointments] = await Promise.all([
        api('/api/v1/notification-preferences'),
        api('/api/v1/care/reminders'),
        api('/api/v1/care/upcoming-appointments'),
      ]);
      allowed = prefs?.pushEnabled !== false;
      const plan = allowed ? planReminders(medicines, appointments) : [];
      const print = JSON.stringify([uid, plan]);
      if (print !== (await AsyncStorage.getItem(PLAN_KEY))) {
        // Signed out while the answers were on their way: leave nothing behind.
        if ((await getStoredUserId()) !== uid) return;
        await schedule(plan, uid);
        await AsyncStorage.setItem(PLAN_KEY, print);
      }
      plannedAt = Date.now();
      plannedFor = uid;
    }
    if (allowed) await showNew(uid);
  } catch {
    /* tried again in 30 seconds */
  } finally {
    running = false;
  }
}

/** The settings screen's test, when there is no server push to test. */
export async function showTestAlert() {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'NessaHub test', body: 'Notifications are working on this phone.', sound: 'default', data: { test: true } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: 'updates' },
  });
}
