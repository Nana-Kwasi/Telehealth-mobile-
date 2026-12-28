import { useState } from 'react';

/*
 * Unsaved typing that survives switching tabs or pages. Kept in memory only:
 * never written to the device, and wiped at sign-out.
 */
const drafts = new Map();

export const clearDrafts = () => drafts.clear();
export const hasDraft = (prefix) => [...drafts.keys()].some((k) => k.startsWith(prefix));
export const dropDraft = (prefix) => { [...drafts.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => drafts.delete(k)); };

/** useState that remembers its value under `key` until dropDraft or sign-out. */
export function useDraft(key, initial) {
  const read = () => (drafts.has(key) ? drafts.get(key) : initial);
  const [held, setHeld] = useState(() => ({ key, value: read() }));
  const value = held.key === key ? held.value : read();
  const set = (next) => setHeld((prev) => {
    const now = prev.key === key ? prev.value : read();
    const v = typeof next === 'function' ? next(now) : next;
    drafts.set(key, v);
    return { key, value: v };
  });
  return [value, set];
}
