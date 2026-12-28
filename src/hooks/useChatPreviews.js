import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/apiClient';

/**
 * Last message and unread count for each of my doctor–patient chats, by the other
 * person's id. The list used to say "Tap to start a conversation" until a chat was
 * opened, so nobody could tell who had written to them.
 */
export default function useChatPreviews(userId) {
  const [previews, setPreviews] = useState({});
  const refresh = useCallback(() => api('/api/v1/doctor-chats/previews')
    .then((rows) => setPreviews(Object.fromEntries((rows || []).map((r) => [r.userId, r]))))
    .catch(() => {}), []);
  useEffect(() => {
    if (!userId) return undefined;
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [userId, refresh]);
  return { previews, refresh };
}

/** The same for therapy and staff chats; a therapist's clients are listed even before the first message. */
export function useThreadPreviews(userId) {
  const [rows, setRows] = useState([]);
  const refresh = useCallback(() => api('/api/v1/care/chats/previews')
    .then((r) => setRows(Array.isArray(r) ? r : []))
    .catch(() => {}), []);
  useEffect(() => {
    if (!userId) return undefined;
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [userId, refresh]);
  return { rows, refresh };
}

/** Having a conversation open is reading it: clears the count and stops the "unread message" email. */
export function markReadWith(userId) {
  return api(`/api/v1/care/chats/with/${userId}/read`, { method: 'POST', body: {} }).catch(() => {});
}

/** One line for the list: "You: …", the text, or what kind of file it was. */
export function previewLine(last, myId) {
  if (!last) return '';
  const body = !last.type || last.type === 'text' ? last.text : last.type === 'audio' ? 'Voice message' : last.fileName || (last.type === 'image' ? 'Photo' : 'File');
  return last.from === myId ? `You: ${body}` : body;
}

const time = (m) => { const t = m?.timestamp; const v = t?.toMillis ? t.toMillis() : new Date(t?.toDate ? t.toDate() : t || 0).getTime(); return Number.isNaN(v) ? 0 : v; };

/** Newest of the message list on screen and the preview from the server. */
export function newest(a, b) { return time(b) > time(a) ? b : a || b; }

/** People I have talked to first, newest message on top; the rest keep their order. */
export function byLatestChat(people, previews) {
  return [...people].sort((a, b) => time(previews[b.id]) - time(previews[a.id]));
}
