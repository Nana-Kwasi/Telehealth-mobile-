import { api } from '../services/apiClient';

/**
 * Is a typed pharmacy already on NessaHub?
 *
 * Suggestions only: two pharmacies can share a name, so a person always picks.
 * Only branches are offered, because only a branch can receive a prescription.
 */

// Words most pharmacies share; matching on them would suggest everybody.
const GENERIC = new Set(['pharmacy', 'pharmacies', 'pharma', 'chemist', 'chemists', 'chemical', 'drug', 'drugs', 'drugstore',
  'store', 'shop', 'ltd', 'limited', 'company', 'enterprise', 'branch', 'the', 'and']);

const words = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const keyWords = (s) => words(s).filter((w) => w.length >= 3 && !GENERIC.has(w));

/** Last nine digits, so 024…, +233 24… and 23324… are the same number. */
const phoneKey = (s) => {
  const d = String(s || '').replace(/\D/g, '');
  return d.length >= 9 ? d.slice(-9) : '';
};
const phoneOf = (o) => o?.phone || o?.contactNumber || o?.contact || '';

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

const sameWord = (typed, known) => {
  if (known.startsWith(typed)) return true;
  const allowed = typed.length >= 8 ? 2 : typed.length >= 5 ? 1 : 0;
  return allowed > 0 && Math.abs(typed.length - known.length) <= allowed && distance(typed, known) <= allowed;
};

/** Best matches first. `directory` is a list of { ph, br, branches }. */
export function matchPharmacies(directory, { name, phone } = {}, limit = 4) {
  const typed = keyWords(name);
  const typedPhone = phoneKey(phone);
  const found = [];
  for (const row of directory || []) {
    const samePhone = !!typedPhone && [phoneOf(row.br), phoneOf(row.ph)].some((p) => phoneKey(p) === typedPhone);
    const own = keyWords(row.ph?.pharmacyName || row.ph?.name);
    const place = keyWords([row.br?.branchName, row.br?.area, row.br?.city, row.br?.address].filter(Boolean).join(' '));
    const inName = typed.filter((t) => own.some((k) => sameWord(t, k))).length;
    const inPlace = typed.filter((t) => place.some((k) => sameWord(t, k))).length;
    const sameName = inName > 0 && inName * 2 >= Math.min(typed.length, own.length);
    if (!samePhone && !sameName) continue;
    found.push({ ...row, samePhone, score: (samePhone ? 100 : 0) + inName * 10 + inPlace });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, limit);
}

let cached = null;

/** Every active NessaHub pharmacy branch. Kept five minutes; a failure is never kept. */
export function loadPharmacyDirectory() {
  if (cached && Date.now() - cached.at < 300000) return cached.promise;
  const promise = (async () => {
    const parents = (await api('/api/v1/pharmacies?status=active')) || [];
    const lists = await Promise.all(parents.map((ph) => api(`/api/v1/pharmacy-branches?pharmacyId=${ph.id}&status=active`)));
    return parents.flatMap((ph, i) => (lists[i] || []).map((br) => ({ ph, br, branches: lists[i] })));
  })();
  cached = { at: Date.now(), promise };
  promise.catch(() => { cached = null; });
  return promise;
}
