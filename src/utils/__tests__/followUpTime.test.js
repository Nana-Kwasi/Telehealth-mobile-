import { dayText, daysLeftText, followUpState } from '../followUpTime';

const open = { enabled: true, open: true, lastDay: '2027-01-08', daysLeft: 6 };

test('says how long is left in plain words', () => {
  expect(daysLeftText(5)).toBe('5 days left');
  expect(daysLeftText(1)).toBe('1 day left');
  expect(daysLeftText(0)).toBe('Last day today');
  expect(dayText('2027-01-08')).toMatch(/Fri,? 8 Jan/);
});

test('shows the right state', () => {
  expect(followUpState(null)).toBeNull();
  expect(followUpState({ enabled: false, open: true })).toBeNull();
  expect(followUpState(open)).toBe('open');
  expect(followUpState({ ...open, daysLeft: 3 })).toBe('ending');
  expect(followUpState({ ...open, daysLeft: 0, nextVisitAt: '2027-01-09T10:00:00Z' })).toBe('visit');
  expect(followUpState({ ...open, daysLeft: 0, keptOpen: true })).toBe('kept');
  expect(followUpState({ ...open, open: false, daysLeft: 0 })).toBe('closed');
});
