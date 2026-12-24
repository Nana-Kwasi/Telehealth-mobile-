import { api, getStoredUserId, getStoredEmail } from './apiClient';
import { payForBooking } from './paystack';

/** The next `days` days, starting tomorrow, as YYYY-MM-DD in local time. */
export function upcomingDays(days = 14) {
  const out = [];
  const d = new Date();
  for (let i = 1; i <= days; i += 1) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export const SESSION_TIMES = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

/** Busy times for that therapist on that day ("HH:MM"), from their calendar. */
export async function busyTimes(therapistId, day) {
  try {
    const list = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`);
    return (Array.isArray(list) ? list : [])
      .filter((c) => !/cancel/i.test(c.status || ''))
      .map((c) => new Date(c.scheduledTime))
      .filter((t) => {
        const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
        return k === day;
      })
      .map((t) => `${String(t.getHours()).padStart(2, '0')}:00`);
  } catch { return []; }
}

/**
 * Book and pay for the first therapy session, in the order that never leaves
 * someone charged for nothing:
 *   1. the server confirms the time is bookable (away, full day, clash)
 *   2. Paystack takes the payment (polled until confirmed)
 *   3. the payment goes on their Billing history
 *   4. the therapist is assigned (they are emailed)
 *   5. the session request is created (the therapist is emailed to confirm)
 * Returns { ok, message }.
 */
export async function bookFirstTherapySession({ therapist, amount, quote, day, time, durationMinutes = 50 }) {
  const clientId = await getStoredUserId();
  if (!clientId) return { ok: false, message: 'Please sign in again.' };
  const when = new Date(`${day}T${time}:00`);
  if (Number.isNaN(when.getTime()) || when <= new Date()) return { ok: false, message: 'Please choose a time in the future.' };

  try {
    await api('/api/v1/scheduled-calls/check', {
      method: 'POST',
      body: { therapistId: therapist.id, scheduledTime: when.toISOString(), durationMinutes },
    });
  } catch (e) {
    return { ok: false, message: e?.message || 'That time is not available. Please choose another.' };
  }

  const paid = await payForBooking({
    email: await getStoredEmail(),
    amount,
    purpose: 'therapy_session',
    metadata: {
      therapistId: therapist.id,
      clientId,
      providerId: therapist.id,
      serviceType: 'therapy',
      promotionId: quote?.discounted ? quote.promotionId : null,
      listPrice: Number(therapist.sessionRate) || null,
    },
  });
  if (!paid.ok) return { ok: false, message: paid.reason || 'Payment was not completed.' };

  if (paid.reference) {
    await api('/api/v1/payments/record', {
      method: 'POST',
      body: { reference: paid.reference, description: `Therapy session with ${therapist.name}` },
    }).catch(() => {});
  }

  try {
    await api('/api/v1/therapy-management/client-select-therapist', {
      method: 'POST', body: { clientId, therapistId: therapist.id },
    });
  } catch (e) {
    return { ok: false, paid: true, message: `Your payment went through, but we could not assign ${therapist.name}. Please contact support. ${e?.message || ''}`.trim() };
  }

  try {
    await api('/api/v1/scheduled-calls', {
      method: 'POST',
      body: {
        therapistId: therapist.id,
        clientId,
        scheduledTime: when.toISOString(),
        durationMinutes,
        title: 'First therapy session',
        notes: 'First session, booked when joining therapy.',
        status: 'pending',
        paymentReference: paid.reference || null,
        metadataJson: JSON.stringify({ paymentReference: paid.reference || null, amountPaid: paid.amount ?? null, currency: paid.currency || null }),
      },
    });
  } catch (e) {
    return { ok: true, paid: true, partial: true, message: `You are with ${therapist.name}, but the session time could not be saved (${e?.message || 'error'}). Please choose a time from Schedule; your payment is on Billing.` };
  }
  return { ok: true, paid: true, message: `Booked. ${therapist.name} will confirm your first session.` };
}
