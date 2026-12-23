import { avatarOf, resolveFileUrl } from '../mediaUrl';
import { getMessageMediaUrl } from '../therapistClientChat';
import { dateMillis, firstDate, formatDate, toDateSafe } from '../dateDisplay';

jest.mock('../../services/apiClient', () => ({ API_BASE: 'https://api.test' }));

const path = '/api/v1/files/0b1f/raw?token=1798000000.abc-_1';

test('file links keep their expiring token and point at the current API', () => {
  expect(resolveFileUrl(path)).toBe(`https://api.test${path}`);
  expect(getMessageMediaUrl({ mediaUrl: `http://172.20.10.4:8085${path}` })).toBe(`https://api.test${path}`);
  expect(resolveFileUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
});

test('a profile picture is found under any saved name, ignoring local-only links', () => {
  expect(avatarOf({ photoURL: 'file:///tmp/a.jpg' }, { profilePhotoUrl: path })).toBe(`https://api.test${path}`);
  expect(avatarOf({ metadataJson: JSON.stringify({ avatarUrl: path }) })).toBe(`https://api.test${path}`);
  expect(avatarOf(null, {})).toBeNull();
});

test('dates parse from every shape the API has used, and never show "Invalid Date"', () => {
  const ms = Date.parse('2026-01-10T10:00:00Z');
  expect(dateMillis('2026-01-10T10:00:00Z')).toBe(ms);
  expect(dateMillis({ seconds: ms / 1000 })).toBe(ms);
  expect(dateMillis(ms / 1000)).toBe(ms);
  expect(toDateSafe('nonsense')).toBeNull();
  expect(formatDate(undefined)).toBe('—');
  expect(firstDate(null, '', '2026-01-10T10:00:00Z').getTime()).toBe(ms);
});
