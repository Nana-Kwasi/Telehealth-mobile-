import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { api, getStoredToken } from '../services/apiClient';
import { dayText, daysLeftText, followUpState } from '../utils/followUpTime';

/** The follow-up period between me and this person. Null until loaded, or when nothing is limited. */
export function useFollowUp(otherId) {
  const [period, setPeriod] = useState(null);
  const reload = useCallback(() => {
    if (!otherId) { setPeriod(null); return; }
    api(`/api/v1/care-periods/with/${otherId}`).then(setPeriod).catch(() => {});
  }, [otherId]);
  useEffect(() => {
    setPeriod(null);
    reload();
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [reload]);
  return { period, setPeriod, reload, closed: followUpState(period) === 'closed' };
}

function Btn({ label, onPress, main, on, disabled }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!disabled, selected: !!on }} disabled={disabled} onPress={onPress}
      style={[st.btn, main && st.btnMain, on && st.btnOn, disabled && { opacity: 0.6 }]}>
      <Text style={[st.btnText, main && { color: '#fff' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const TIMES = Array.from({ length: 21 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Under a chat's header: how long is left and what to do about it. Same as the website. */
export function FollowUpBar({ period, setPeriod, clinician = false, onBookAgain }) {
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const state = followUpState(period);
  const days = useMemo(() => {
    const out = [];
    if (!period?.lastDay) return out;
    // Ghana time is UTC, so the date part of the ISO string is the local date.
    for (let t = Date.now(); out.length < 60; t += 86_400_000) {
      const d = new Date(t).toISOString().slice(0, 10);
      if (d > period.lastDay) break;
      out.push(d);
    }
    return out;
  }, [period?.lastDay]);
  if (!state) return null;

  const post = async (path, body) => {
    setBusy(true); setError('');
    try {
      setPeriod(await api(`/api/v1/care-periods/${path}`, { method: 'POST', body: body || {} }));
      setOpen(false); setDay(''); setTime('');
    } catch (e) { setError(e?.message || 'That did not work. Please try again.'); }
    finally { setBusy(false); }
  };

  const tone = state === 'closed' ? st.closed : state === 'ending' || (clinician && state === 'kept') ? st.ending : null;

  if (clinician) {
    const held = { safety: 'A safety concern has not been followed up, so the chat is still open.', results: 'Test results are not finished, so the chat is still open.' }[period.holdReason];
    const text = {
      closed: `Follow-up time ended. The chat closed after ${dayText(period.lastDay)}. Give more time to write again.`,
      visit: 'A visit is booked, so this chat stays open.',
      kept: held || 'This chat is still open.',
    }[state] || `${daysLeftText(period.daysLeft)} of follow-up. Last day: ${dayText(period.lastDay)}.`;
    return (
      <View style={[st.bar, tone]}>
        <Text style={st.text}>{text}</Text>
        <View style={st.row}>
          {!open ? <Btn label="Give more time (free)" onPress={() => setOpen(true)} />
            : (period.kind === 'therapy' ? [14, 30, 60, 90] : [3, 7, 14, 30]).map((d) => (
              <Btn key={d} label={`${d} days`} disabled={busy} onPress={() => post(`${period.patientId}/extend`, { days: d })} />
            ))}
          {open ? <Btn label="Cancel" onPress={() => setOpen(false)} /> : null}
        </View>
        {error ? <Text style={st.err} accessibilityRole="alert">{error}</Text> : null}
      </View>
    );
  }

  const name = period.clinicianName;
  const free = period.freeVisitsLeft || 0;
  const text = {
    closed: `Your time with ${name} has ended. You can still read this chat, and your records and prescriptions are in your account. Book again to keep talking. In an emergency, call 112 or go to the nearest hospital.`,
    visit: 'Your next visit is booked, so this chat stays open.',
    kept: `${name} is keeping this chat open for now.`,
  }[state] || `${daysLeftText(period.daysLeft)} to message ${name}. Last day: ${dayText(period.lastDay)}.${free > 0 ? ` ${free} free follow-up visit${free === 1 ? '' : 's'} left.` : ''}`;
  return (
    <View style={[st.bar, tone]}>
      <Text style={st.text}>{text}</Text>
      {state !== 'visit' && !open ? (
        <View style={st.row}>
          <Btn main label="Book again" onPress={() => onBookAgain(navigation)} />
          {free > 0 ? <Btn label="Use free visit" onPress={() => setOpen(true)} /> : null}
          {state === 'ending' && !period.declined ? <Btn label="No thanks" disabled={busy} onPress={() => post(`${period.clinicianId}/decline`)} /> : null}
        </View>
      ) : null}
      {open ? (
        <View>
          <Text style={st.label}>Day</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {days.map((d) => <Btn key={d} label={dayText(d)} on={day === d} onPress={() => setDay(d)} />)}
          </ScrollView>
          <Text style={st.label}>Time</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {TIMES.map((t) => <Btn key={t} label={t} on={time === t} onPress={() => setTime(t)} />)}
          </ScrollView>
          <View style={st.row}>
            <Btn main label={busy ? 'Booking…' : 'Book free visit'} disabled={busy || !day || !time}
              onPress={() => post(`${period.clinicianId}/free-visit`, { scheduledAt: `${day}T${time}:00` })} />
            <Btn label="Cancel" onPress={() => { setOpen(false); setError(''); }} />
          </View>
        </View>
      ) : null}
      {error ? <Text style={st.err} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

/** "Includes 7 days of chat and 1 free follow-up visit", shown before paying. */
export function FollowUpOffer({ clinicianId, style, showPrice = true }) {
  const [offer, setOffer] = useState(null);
  const [price, setPrice] = useState(null);
  useEffect(() => {
    let live = true;
    setOffer(null);
    setPrice(null);
    if (clinicianId) {
      getStoredToken().then((t) => (t ? api(`/api/v1/payments/price/${clinicianId}`) : null))
        .then((r) => { if (live) setPrice(r); }).catch(() => {});
      api(`/api/v1/care-periods/offer/${clinicianId}`, { authenticated: false })
        .then((r) => { if (live) setOffer(r); }).catch(() => {});
    }
    return () => { live = false; };
  }, [clinicianId]);
  return (
    <>
      {showPrice && price?.discounted ? (
        <Text style={[st.offer, style]}>{price.offer}: you pay GHS {Number(price.due).toFixed(2)} instead of GHS {Number(price.fee).toFixed(2)}.</Text>
      ) : null}
      {offer?.enabled ? <Text style={[st.offer, style]}>{offer.text}</Text> : null}
    </>
  );
}

const st = StyleSheet.create({
  bar: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#eff6ff', borderBottomWidth: 1, borderBottomColor: '#dbeafe' },
  ending: { backgroundColor: '#fffbeb', borderBottomColor: '#fde68a' },
  closed: { backgroundColor: '#f8fafc', borderTopWidth: 1, borderTopColor: '#e2e8f0', borderBottomWidth: 0, paddingVertical: 16 },
  text: { fontSize: 14, lineHeight: 20, color: '#1e293b' },
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  btn: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#fff', borderRadius: 8, paddingHorizontal: 12, marginRight: 8, marginBottom: 6 },
  btnMain: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  btnOn: { borderColor: '#1d4ed8', backgroundColor: '#dbeafe' },
  btnText: { fontSize: 13, fontWeight: '600', color: '#1e293b' },
  label: { fontSize: 13, fontWeight: '600', color: '#475569', marginTop: 8, marginBottom: 4 },
  err: { color: '#b91c1c', fontWeight: '600', fontSize: 13, marginTop: 6 },
  offer: { fontSize: 13, fontWeight: '600', color: '#166534', marginTop: 6 },
});
