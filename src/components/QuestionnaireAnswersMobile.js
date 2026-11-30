import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getQuestionnaireGroupedSections } from '../utils/clientTherapyMetrics';
import { EmptyLineMobile } from './EmptyStateMobile';

const SEVERITY_TONE = (total) => (total >= 20 ? ['#fef2f2', '#b91c1c'] : total >= 15 ? ['#fff7ed', '#c2410c']
  : total >= 10 ? ['#fffbeb', '#b45309'] : total >= 5 ? ['#f0f9ff', '#0369a1'] : ['#f0fdf4', '#15803d']);

/**
 * Every questionnaire answer, grouped by the questionnaire's own sections, with
 * the PHQ-9 total worked out. Shared by the client's Settings › Therapy tab and
 * the therapist's client page, so both show exactly the same answers.
 */
export default function QuestionnaireAnswersMobile({ answers, accent = '#5046bd', title = 'Questionnaire answers', intro, questionnaireOnly = false }) {
  const sections = getQuestionnaireGroupedSections(answers, { questionnaireOnly });
  const [open, setOpen] = useState(() => new Set(sections.slice(0, 2).map((x) => x.id)));
  const total = sections.reduce((n, x) => n + x.rows.length, 0);
  const phq = sections.find((x) => x.phq9Summary)?.phq9Summary;

  if (!sections.length) {
    return (
      <View style={st.card}>
        <Text style={st.title}>{title}</Text>
        <EmptyLineMobile icon="PrescriptionDocument" tone="violet" style={st.muted}>No questionnaire answers on file yet.</EmptyLineMobile>
      </View>
    );
  }
  const toggle = (id) => setOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [bg, ink] = phq ? SEVERITY_TONE(phq.total) : ['#f1f5f9', '#334155'];

  return (
    <View>
      <View style={st.card}>
        <Text style={st.title}>{title}</Text>
        {intro ? <Text style={st.muted}>{intro}</Text> : null}
        <View style={st.statRow}>
          <View style={[st.stat, { backgroundColor: '#f5f3ff' }]}>
            <Text style={[st.statNum, { color: accent }]}>{total}</Text>
            <Text style={st.statLabel}>answers</Text>
          </View>
          <View style={[st.stat, { backgroundColor: '#f5f3ff' }]}>
            <Text style={[st.statNum, { color: accent }]}>{sections.length}</Text>
            <Text style={st.statLabel}>sections</Text>
          </View>
          {phq ? (
            <View style={[st.stat, { backgroundColor: bg }]}>
              <Text style={[st.statNum, { color: ink }]}>{phq.total}<Text style={st.statOf}>/27</Text></Text>
              <Text style={[st.statLabel, { color: ink }]}>PHQ-9{phq.severity?.label ? ` · ${phq.severity.label}` : ''}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {sections.map((section) => {
        const isOpen = open.has(section.id);
        return (
          <View key={section.id} style={st.section}>
            <TouchableOpacity style={st.sectionHead} onPress={() => toggle(section.id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
              <Text style={st.sectionTitle}>{section.title}</Text>
              <Text style={st.count}>{section.rows.length}</Text>
              <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
            </TouchableOpacity>
            {isOpen ? section.rows.map((row, i) => (
              <View key={row.fieldKey} style={[st.row, i === 0 && { borderTopWidth: 0 }]}>
                <Text style={st.q}>{row.label}</Text>
                <Text style={st.a}>{row.value}</Text>
              </View>
            )) : null}
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  title: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  muted: { fontSize: 13.5, color: '#64748b', marginTop: 6, lineHeight: 19 },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 10 },
  statNum: { fontSize: 22, fontWeight: '800' },
  statOf: { fontSize: 13, fontWeight: '600' },
  statLabel: { fontSize: 12, color: '#475569', fontWeight: '600', marginTop: 2 },
  section: { backgroundColor: '#fff', borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  sectionTitle: { flex: 1, fontSize: 15.5, fontWeight: '700', color: '#0f172a' },
  count: { fontSize: 12, fontWeight: '700', color: '#64748b', backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  row: { paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  q: { fontSize: 13, color: '#64748b', lineHeight: 18 },
  a: { fontSize: 15, color: '#0f172a', fontWeight: '600', marginTop: 3, lineHeight: 21 },
});
