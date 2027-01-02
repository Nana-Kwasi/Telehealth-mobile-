jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import * as Notifications from 'expo-notifications';
import { newNotices, planReminders } from '../../services/phoneAlerts';
import { targetForPush } from '../../services/pushRouting';
import { dataOf, setOpenScreen } from '../../services/notificationService';

const { handleNotification } = Notifications.setNotificationHandler.mock.calls[0][0];
const now = new Date(2027, 0, 1, 9, 0);

describe('where a tapped alert goes', () => {
  test('each role gets its own screen', () => {
    const link = '/dashboard/messages';
    expect(targetForPush({ link }, 'medical')).toEqual({ stack: 'MedicalMain', screen: 'MedicalMessages' });
    expect(targetForPush({ link }, 'doctor')).toEqual({ stack: 'DoctorMain', screen: 'DoctorMessages' });
    expect(targetForPush({ link }, 'therapy')).toEqual({ stack: 'Main', screen: 'Messages' });
  });
  test('home care: the visit for a patient, the bookings for a nurse', () => {
    expect(targetForPush({ link: '/home-care/booking/ab-1' }, 'medical'))
      .toEqual({ stack: 'HomeCareFlow', screen: 'HomeCareBookingStatus', params: { bookingId: 'ab-1' } });
    expect(targetForPush({ link: '/dashboard/bookings' }, 'homecare_nurse')).toEqual({ stack: 'HomeCareNurseMain', screen: 'NurseBookings' });
    expect(targetForPush({ link: '/unknown' }, 'homecare_nurse').screen).toBe('NurseDashboard');
  });
  test('a ringing call and a test stay where they are; an unknown link opens the list', () => {
    expect(targetForPush({ eventType: 'call.incoming', link: '/dashboard/incoming-call' }, 'medical')).toBeNull();
    expect(targetForPush({ test: true }, 'medical')).toBeNull();
    expect(targetForPush({ link: '/dashboard/nowhere' }, 'medical').screen).toBe('MedicalNotifications');
  });
});

describe('reminders kept on the phone', () => {
  const med = (o) => ({ active: true, ends_on: null, times_of_day: ['08:00', '20:00'], medication: 'Sertraline', ...o });
  test('two medicines at one time make one alert, and none is named', () => {
    const plan = planReminders([med(), med({ medication: 'Metformin' })], [], now);
    expect(plan.map((p) => p.daily)).toEqual(['08:00', '20:00']);
    expect(JSON.stringify(plan)).not.toMatch(/Sertraline|Metformin/);
  });
  test('a course stops on its last day, and stopped or finished ones are left out', () => {
    const plan = planReminders([med({ ends_on: '2027-01-02' }), med({ active: false }), med({ ends_on: '2026-12-31' })], [], now);
    expect(plan.map((p) => new Date(p.at).toString())).toEqual(
      [new Date(2027, 0, 1, 20), new Date(2027, 0, 2, 8), new Date(2027, 0, 2, 20)].map(String));
  });
  test('an appointment is announced a day and an hour before, never late', () => {
    const at = now.getTime() + 3 * 3600_000;
    const plan = planReminders([], [{ at }], now);
    expect(plan).toHaveLength(1);
    expect(plan[0].at).toBe(at - 3600_000);
  });
  test('never more than the iPhone limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => med({ ends_on: '2027-02-01', times_of_day: [`${String(i).padStart(2, '0')}:00`] }));
    expect(planReminders(many, [], now).length).toBeLessThanOrEqual(60);
  });
});

test('only fresh, unread, new notices make a banner', () => {
  const t = Date.now();
  const n = (id, age, more) => ({ id, createdAt: new Date(t - age).toISOString(), eventType: 'message.received', ...more });
  const list = [n(1, 1000), n(2, 1000, { readAt: 'x' }), n(3, 3600_000), n(4, 1000, { eventType: 'medication.reminder' }), n(5, 60_000)];
  expect(newNotices(list, t - 30_000, t).map((x) => x.id)).toEqual([1]);
});

test('an open chat does not announce itself, and a ringing call shows no banner', async () => {
  const note = (eventType) => ({ request: { content: { data: { eventType } } } });
  expect((await handleNotification(note('message.received'))).shouldShowBanner).toBe(true);
  setOpenScreen('MedicalMessages');
  expect((await handleNotification(note('message.received'))).shouldShowBanner).toBe(false);
  expect((await handleNotification(note('appointment.reminder'))).shouldShowBanner).toBe(true);
  expect((await handleNotification(note('call.incoming'))).shouldShowBanner).toBe(false);
});

test('data is found where Firebase leaves it', () => {
  expect(dataOf({ request: { content: { data: null }, trigger: { remoteMessage: { data: { link: 'x' } } } } })).toEqual({ link: 'x' });
});
