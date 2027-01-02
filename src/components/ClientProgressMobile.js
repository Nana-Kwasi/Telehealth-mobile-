import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../services/apiClient';

/*
 * Client progress as two answers that are never averaged together: how the
 * client is feeling, and how much they are taking part. Same endpoint and
 * wording as the website (Common/ClientProgress.js). Nothing is worked out here.
 */
const FEELING = {
  better: { icon: 'trending-up', fg: '#14693a', bg: '#dcf5e5' },
  same: { icon: 'remove', fg: '#3f4c5f', bg: '#edf1f6' },
  worse: { icon: 'trending-down', fg: '#9c2a1c', bg: '#fde9e5' },
  mixed: { icon: 'shuffle', fg: '#8a4b08', bg: '#fdf0da' },
  started: { icon: 'time-outline', fg: '#3f4c5f', bg: '#edf1f6' },
  none: { icon: 'time-outline', fg: '#3f4c5f', bg: '#edf1f6' },
};
export const feelingStyle = (status) => FEELING[status] || FEELING.none;
const CHANGE = { better: 'better', same: 'about the same', worse: 'worse', started: 'first score' };

export function FeelingPill({ feeling }) {
  const { icon, fg, bg } = feelingStyle(feeling?.status);
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={14} color={fg} />
      <Text style={[s.pillText, { color: fg }]}>{feeling?.label || 'Nothing yet'}</Text>
    </View>
  );
}

function Row({ name, value, hint, status }) {
  return (
    <View style={s.row} accessible accessibilityLabel={`${name}: ${value}. ${hint}`}>
      <View style={s.grow}>
        <Text style={s.name}>{name}</Text>
        <Text style={s.hint}>{hint}</Text>
      </View>
      <Text style={[s.value, { color: feelingStyle(status).fg }]}>{value}</Text>
    </View>
  );
}

export function ProgressBodyMobile({ data, clinician = false }) {
  if (!data) return null;
  const { feeling, takingPart } = data;
  const { mood } = feeling;
  return (
    <View>
      <View style={s.head}>
        <Text style={s.title}>{clinician ? 'How they are feeling' : 'How you’re feeling'}</Text>
        <FeelingPill feeling={feeling} />
      </View>
      {feeling.safetyMessage ? <Text style={s.safety} accessibilityRole="alert">{feeling.safetyMessage}</Text> : null}
      {feeling.measures.map((m) => (
        <Row key={m.code} name={`${m.purpose} (${m.name})`} status={m.status}
          value={m.readings > 1 ? `${m.first} → ${m.latest}` : `${m.latest}`}
          hint={`${m.severityLabel}, ${CHANGE[m.status]}${m.halved ? ', halved since the start' : ''}${m.outOfDate ? ', out of date' : ''}`} />
      ))}
      {mood.first !== null ? (
        <Row name="Mood check-ins" status={mood.status} value={`${mood.first} → ${mood.latest}`} hint={`Out of 10, ${CHANGE[mood.status]}`} />
      ) : null}
      <Text style={s.note}>{feeling.detail}{feeling.measures.length ? ' Lower questionnaire scores are better.' : ''}</Text>

      <View style={[s.head, s.second]}>
        <Text style={s.title}>Taking part</Text>
        <Text style={s.score}>{takingPart.score === null ? 'Nothing yet' : `${takingPart.score}%`}</Text>
      </View>
      {takingPart.parts.map((p) => (
        <View key={p.key} style={s.part}>
          <View style={s.partTop}>
            <Text style={[s.name, s.grow]}>{p.label}</Text>
            <Text style={s.partValue}>{p.value === null ? 'Nothing yet' : `${p.value}%`}</Text>
          </View>
          {p.value !== null ? <View style={s.track}><View style={[s.fill, { width: `${p.value}%` }]} /></View> : null}
          <Text style={s.hint}>{p.detail}</Text>
        </View>
      ))}
    </View>
  );
}

/** The clinician's view, above the questionnaires on a client's Measures tab. */
export function ClientProgressPanelMobile({ clientId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    let live = true;
    api(`/api/v1/progress/clients/${clientId}`)
      .then((d) => { if (live) { setData(d); setError(''); } })
      .catch((e) => { if (live) setError(e?.message || 'Progress could not be loaded.'); });
    return () => { live = false; };
  }, [clientId]));
  return (
    <View style={s.panel}>
      {data ? <ProgressBodyMobile data={data} clinician /> : <Text style={s.note}>{error || 'Loading…'}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#e8eef5' },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  second: { borderTopWidth: 1, borderTopColor: '#e8eef5', marginTop: 14, paddingTop: 14 },
  title: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 99 },
  pillText: { fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  grow: { flex: 1 },
  name: { fontSize: 14, fontWeight: '600', color: '#1e293b' },
  hint: { fontSize: 12, color: '#526077', marginTop: 1 },
  value: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 12.5, color: '#526077', lineHeight: 18, marginTop: 6 },
  safety: { backgroundColor: '#fde9e5', color: '#8c2215', fontSize: 13.5, fontWeight: '600', lineHeight: 19, padding: 11, borderRadius: 10, overflow: 'hidden', marginBottom: 8 },
  score: { fontSize: 18, fontWeight: '700', color: '#14693a' },
  part: { paddingVertical: 6 },
  partTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partValue: { fontSize: 14, fontWeight: '700', color: '#1e293b' },
  track: { height: 7, borderRadius: 99, backgroundColor: '#e8eef5', overflow: 'hidden', marginVertical: 4 },
  fill: { height: 7, borderRadius: 99, backgroundColor: '#35a764' },
});
