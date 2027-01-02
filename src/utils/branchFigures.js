/**
 * What a pharmacy branch's home shows, worked out from its prescriptions.
 * Shared by web and mobile: keep the two copies in step
 * (Telehealth/src/utils/branchFigures.js).
 */
const HOUR = 3600000;
const DAY = 24 * HOUR;

export const toMillis = (ts) => {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts < 1e12 ? ts * 1000 : ts;
  if (typeof ts === 'string') { const n = Date.parse(ts); return Number.isFinite(n) ? n : 0; }
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return typeof ts.seconds === 'number' ? ts.seconds * 1000 : 0;
};

export const formatWait = (ms) => {
  const h = ms / HOUR;
  if (h < 1) return `${Math.max(1, Math.round(ms / 60000))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
};

const statusOf = (rx) => rx.pharmacyStatus || 'sent';
const isClosed = (rx) => ['CANCELLED', 'EXPIRED'].includes(String(rx.lifecycleStatus || '').toUpperCase());
const touched = (rx) => Math.max(toMillis(rx.updatedAt), toMillis(rx.createdAt));
const doneAt = (rx) => toMillis(rx.deliveredAt) || toMillis(rx.updatedAt) || toMillis(rx.createdAt);

/** Why this prescription needs someone now, or null. */
function attention(rx, now) {
  const st = statusOf(rx);
  const wait = now - toMillis(rx.createdAt);
  if (st === 'sent') return { kind: 'new', label: wait > 4 * HOUR ? 'Waiting too long' : 'New', tone: wait > 4 * HOUR ? 'rose' : 'amber', wait, rank: wait > 4 * HOUR ? 0 : 2 };
  const idle = now - touched(rx);
  if (st === 'partially_fulfilled' && (rx.medications || []).some((m) => ['not_available', 'alternative_suggested', 'pending'].includes(m.drugStatus))) {
    return { kind: 'stock', label: 'Medicine missing', tone: 'violet', wait: idle, rank: 1 };
  }
  if (st === 'accepted' && idle > DAY) return { kind: 'stuck', label: 'Not started', tone: 'rose', wait: idle, rank: 1 };
  if (st === 'ready' && idle > 2 * DAY) return { kind: 'pickup', label: 'Not collected', tone: 'amber', wait: idle, rank: 3 };
  return null;
}

export function branchFigures(all, branchId, now = Date.now()) {
  const list = (all || []).filter((rx) => !isClosed(rx)
    && ((rx.branchId || rx.pharmacyBranchId || '') === branchId || (rx.medications || []).some((m) => m.transferBranchId === branchId)));
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const today = midnight.getTime();
  const count = (f) => list.filter(f).length;
  const delivered = list.filter((rx) => statusOf(rx) === 'delivered');

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(midnight); d.setDate(d.getDate() - (13 - i));
    return { from: d.getTime(), label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), received: 0, delivered: 0 };
  });
  const dayOf = (ms) => { for (let i = days.length - 1; i >= 0; i -= 1) if (ms >= days[i].from) return days[i]; return null; };
  list.forEach((rx) => { const d = dayOf(toMillis(rx.createdAt)); if (d) d.received += 1; });
  delivered.forEach((rx) => { const d = dayOf(doneAt(rx)); if (d) d.delivered += 1; });
  const sum = (from, to, k) => days.slice(from, to).reduce((n, d) => n + d[k], 0);

  const medicines = {};
  const lines = { available: 0, missing: 0, waiting: 0 };
  list.forEach((rx) => (rx.medications || []).forEach((m) => {
    const name = String(m.name || '').trim();
    if (name && now - toMillis(rx.createdAt) < 30 * DAY) medicines[name] = (medicines[name] || 0) + 1;
    if (statusOf(rx) === 'delivered') return;
    const s = m.drugStatus || 'pending';
    if (['available', 'approved_replacement'].includes(s)) lines.available += 1;
    else if (['not_available', 'alternative_suggested'].includes(s)) lines.missing += 1;
    else lines.waiting += 1;
  }));

  const hours = list.filter((rx) => ['ready', 'delivered'].includes(statusOf(rx)))
    .map((rx) => ((statusOf(rx) === 'delivered' ? doneAt(rx) : toMillis(rx.updatedAt)) - toMillis(rx.createdAt)) / HOUR)
    .filter((h) => h > 0).sort((a, b) => a - b);

  return {
    list,
    incoming: count((rx) => statusOf(rx) === 'sent'),
    preparing: count((rx) => ['accepted', 'partially_fulfilled'].includes(statusOf(rx))),
    ready: count((rx) => statusOf(rx) === 'ready'),
    delivered: delivered.length,
    receivedToday: count((rx) => toMillis(rx.createdAt) >= today),
    deliveredToday: delivered.filter((rx) => doneAt(rx) >= today).length,
    attention: list.map((rx) => ({ rx, ...attention(rx, now) })).filter((x) => x.kind)
      .sort((a, b) => a.rank - b.rank || b.wait - a.wait),
    days,
    week: { received: sum(7, 14, 'received'), receivedBefore: sum(0, 7, 'received'), delivered: sum(7, 14, 'delivered'), deliveredBefore: sum(0, 7, 'delivered') },
    medicines: Object.entries(medicines).map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count).slice(0, 6),
    lines,
    typicalHours: hours.length ? hours[Math.floor((hours.length - 1) / 2)] : null,
    recent: [...list].sort((a, b) => touched(b) - touched(a)).slice(0, 6),
  };
}

/** "3 more than the week before", in words that need no explaining. */
export function againstLastWeek(now, before) {
  if (!now && !before) return 'None this week or last';
  if (now === before) return 'Same as the week before';
  const d = Math.abs(now - before);
  return `${d} ${now > before ? 'more' : 'fewer'} than the week before`;
}
