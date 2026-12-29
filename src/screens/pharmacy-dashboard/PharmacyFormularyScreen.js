import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, RefreshControl, StyleSheet } from 'react-native';
import { api } from '../../services/apiClient';
import { PharmacyColors as C } from '../../constants/colors';
import { PageHeader, Section, Tabs, Button, Empty, Notice, ui } from '../../components/provider/ProviderUI';

/**
 * The pharmacist's formulary on mobile — the twin of web Common/FormularyManager.js.
 * Every prescription check (interactions, duplicates, allergies) runs against
 * this list. A pharmacy sends suggestions; only an appointed medical reviewer
 * (a doctor or pharmacist) changes the list itself.
 */
const EMPTY_DRUG = { genericName: '', brandNames: '', drugClass: '', allergyTerms: '', crossReactiveTerms: '', referenceDosing: '', notes: '' };
const EMPTY_RULE = { subjectA: '', subjectB: '', severity: 'major', effect: '', advice: '' };
const SEVERITIES = [['contraindicated', 'Contraindicated'], ['major', 'Major'], ['moderate', 'Moderate']];

const FIELDS = {
  brandNames: 'Brand names', drugClass: 'Class', allergyTerms: 'Allergy words', crossReactiveTerms: 'Cross-reactive words',
  referenceDosing: 'Reference dosing', notes: 'Notes', severity: 'Severity', effect: 'Effect', advice: 'Advice',
};
const OUTCOME = { pending: ['Waiting for review', '#8a4b09'], approved: ['Approved', '#12602f'], rejected: ['Not accepted', '#8f1d17'] };

const AI_LOOK = { ok: ['Looks right', '#12602f', '#ecfdf3'], careful: ['Check this', '#8a4b09', '#fff7ed'], unsure: ['Not sure', '#475569', '#f1f5f9'] };

function StatusText({ s, by }) {
  const color = s === 'approved' ? '#12602f' : s === 'retired' ? '#64748b' : '#8a4b09';
  return <Text style={[st.status, { color }]}>{s === 'draft' ? 'Not reviewed' : s === 'retired' ? 'Removed' : s}{s === 'approved' && by ? ` · ${by}` : ''}</Text>;
}

export default function PharmacyFormularyScreen() {
  const [data, setData] = useState({ drugs: [], interactions: [] });
  const [tab, setTab] = useState('drugs');
  const [filter, setFilter] = useState('');
  const [drug, setDrug] = useState(null);
  const [rule, setRule] = useState(null);
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [refreshing, setRefreshing] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState('');
  const [ai, setAi] = useState({});
  const [asking, setAsking] = useState({});
  const scroll = useRef(null);

  const load = useCallback(async () => {
    const [d, a, s] = await Promise.all(['', '/access', '/suggestions'].map((p) => api(`/api/v1/ai/prescriptions/formulary${p}`).catch(() => null)));
    if (d) setData({ drugs: d.drugs || [], interactions: d.interactions || [] });
    setCanReview(Boolean(a?.canReview));
    if (Array.isArray(s)) setSuggestions(s);
    if (a?.canReview) api('/api/v1/ai/prescriptions/formulary/ai-notes').then((n) => setAi(n || {})).catch(() => {});
    setRefreshing(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  // The AI helper only points things out; Approve and Decline stay with the reviewer.
  const askAi = async (kind, id) => {
    setAsking((x) => ({ ...x, [id]: true }));
    let note;
    try { note = await api(`/api/v1/ai/prescriptions/formulary/${kind}/${id}/ai-check`, { method: 'POST' }); }
    catch (e) { note = { verdict: 'unsure', note: e?.message || 'The AI helper could not check this one.' }; }
    setAi((x) => ({ ...x, [id]: note }));
    setAsking((x) => ({ ...x, [id]: false }));
  };
  const aiNote = (kind, id) => {
    if (!canReview) return null;
    const n = ai[id];
    const [label, color, bg] = AI_LOOK[n?.verdict] || AI_LOOK.unsure;
    return (
      <>
        {n ? <Text style={[st.aiNote, { backgroundColor: bg }]}><Text style={{ fontWeight: '800', color }}>AI: {label}. </Text>{n.note}</Text> : null}
        <TouchableOpacity onPress={() => askAi(kind, id)} disabled={!!asking[id]} hitSlop={8} accessibilityRole="button">
          <Text style={[st.aiAsk, { color: C.primary }]}>{asking[id] ? 'Checking…' : n ? 'Check again' : 'Ask the AI helper'}</Text>
        </TouchableOpacity>
      </>
    );
  };

  const review = async (kind, id, status) => {
    try {
      const r = await api(`/api/v1/ai/prescriptions/formulary/${kind}/${id}/review`, { method: 'POST', body: { status } });
      await load(); // the card changes first, so it never says "Not reviewed" under "Approved"
      setMsg({ ok: r?.message || (status === 'approved' ? 'Approved.' : 'Removed from the checks.'), err: '' });
    } catch (e) { setMsg({ ok: '', err: e?.message || 'Could not save.' }); }
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const decide = async (id, approve) => {
    setBusy(id);
    try {
      await api(`/api/v1/ai/prescriptions/formulary/suggestions/${id}/decision`, { method: 'POST', body: { approve, note: notes[id] || '' } });
      setMsg({ ok: approve ? 'Approved. The list is updated for every doctor.' : 'Declined. The list is unchanged.', err: '' });
    } catch (e) { setMsg({ ok: '', err: e?.message || 'Could not save.' }); }
    setBusy('');
    load();
  };
  // The form is at the top of a long list: go to it, or the tap seems to do nothing.
  const open = (setter, value) => { setDrug(null); setRule(null); setter(value); scroll.current?.scrollTo({ y: 0, animated: true }); };
  const save = async (kind, body, reset) => {
    try {
      const r = await api(`/api/v1/ai/prescriptions/formulary/${kind}`, { method: 'POST', body });
      setMsg({ ok: r?.message || 'Saved as draft.', err: '' }); reset(null); scroll.current?.scrollTo({ y: 0, animated: true }); load();
    } catch (e) { setMsg({ ok: '', err: e?.message || 'Could not save.' }); }
  };

  const q = filter.trim().toLowerCase();
  const drugs = data.drugs.filter(d => !q || `${d.generic_name} ${d.brand_names} ${d.drug_class}`.toLowerCase().includes(q));
  const rules = data.interactions.filter(r => !q || `${r.subject_a} ${r.subject_b} ${r.effect}`.toLowerCase().includes(q));
  const pending = data.drugs.filter(d => d.status === 'draft').length + data.interactions.filter(r => r.status === 'draft').length;

  const field = (obj, set, key, placeholder, multiline) => (
    <TextInput key={key} style={[ui.input, { marginTop: 8 }, multiline && { minHeight: 72, textAlignVertical: 'top' }]}
      placeholder={placeholder} placeholderTextColor="#94a3b8" value={obj[key] || ''} multiline={multiline}
      onChangeText={(v) => set({ ...obj, [key]: v })} />
  );

  return (
    <ScrollView ref={scroll} style={ui.screen} contentContainerStyle={ui.content} showsVerticalScrollIndicator={false}
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.primary} />}>
      <PageHeader title="Formulary" subtitle="Medicines and interactions every prescription check runs against" />
      <Notice tone={pending ? 'warn' : 'ok'} icon={pending ? 'time-outline' : 'checkmark-circle-outline'}
        text={pending
          ? `${pending} entr${pending === 1 ? 'y is' : 'ies are'} waiting for medical review. Medicines not listed are reported to doctors as "not checked".`
          : 'Everything is reviewed. Medicines not listed are reported to doctors as "not checked".'} />

      <Text style={ui.muted}>{canReview
        ? 'You are a medical reviewer: your approval changes the warnings every doctor on NessaHub sees. The AI helper can point things out, but it can be wrong and it never decides.'
        : 'You can suggest additions, changes and removals. A medical reviewer checks each one, and doctors see no change until it is approved.'}</Text>

      <Tabs accent={C.primary} value={tab} onChange={(t) => { setTab(t); setDrug(null); setRule(null); }}
        tabs={[{ id: 'drugs', label: `Medicines (${data.drugs.length})` }, { id: 'interactions', label: `Interactions (${data.interactions.length})` },
          { id: 'suggestions', label: canReview ? `Waiting (${suggestions.length})` : `My suggestions (${suggestions.length})` }]} />
      {tab !== 'suggestions' ? <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={[ui.input, { flex: 1 }]} placeholder="Search" placeholderTextColor="#94a3b8" value={filter} onChangeText={setFilter} />
        <Button accent={C.primary} icon="add" label={tab === 'drugs' ? 'Medicine' : 'Interaction'}
          onPress={() => (tab === 'drugs' ? open(setDrug, { ...EMPTY_DRUG }) : open(setRule, { ...EMPTY_RULE }))} />
      </View> : null}
      {msg.ok ? <Notice tone="ok" text={msg.ok} /> : null}
      {msg.err ? <Notice tone="err" text={msg.err} /> : null}

      {drug ? (
        <Section title="Medicine" subtitle={canReview ? 'Saved as a draft until approved' : 'Sent to a medical reviewer'}>
          {field(drug, setDrug, 'genericName', 'Generic name *')}
          {field(drug, setDrug, 'brandNames', 'Brand names (comma-separated)')}
          {field(drug, setDrug, 'drugClass', 'Class (e.g. NSAID)')}
          {field(drug, setDrug, 'allergyTerms', 'Allergy words (e.g. penicillin)')}
          {field(drug, setDrug, 'crossReactiveTerms', 'Cross-reactive allergy words')}
          {field(drug, setDrug, 'referenceDosing', 'Reference dosing (shown to doctors exactly as written)', true)}
          <View style={st.actions}>
            <Button accent={C.primary} label={canReview ? 'Save as draft' : 'Send suggestion'} onPress={() => save('drugs', drug, setDrug)} disabled={!drug.genericName.trim()} />
            <Button accent={C.primary} variant="outline" label="Cancel" onPress={() => setDrug(null)} />
          </View>
        </Section>
      ) : null}

      {rule ? (
        <Section title="Interaction" subtitle={canReview ? 'Saved as a draft until approved' : 'Sent to a medical reviewer'}>
          {field(rule, setRule, 'subjectA', 'Medicine A (generic, or class:NSAID)')}
          {field(rule, setRule, 'subjectB', 'Medicine B (generic, or class:…)')}
          <View style={st.sevRow}>
            {SEVERITIES.map(([v, l]) => (
              <TouchableOpacity key={v} style={[st.sev, rule.severity === v && { backgroundColor: C.primary, borderColor: C.primary }]} onPress={() => setRule({ ...rule, severity: v })}>
                <Text style={[st.sevText, rule.severity === v && { color: '#fff' }]}>{l}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {field(rule, setRule, 'effect', 'Effect *')}
          {field(rule, setRule, 'advice', 'Advice to the prescriber')}
          <View style={st.actions}>
            <Button accent={C.primary} label={canReview ? 'Save as draft' : 'Send suggestion'} onPress={() => save('interactions', rule, setRule)} disabled={!rule.subjectA.trim() || !rule.subjectB.trim() || !rule.effect.trim()} />
            <Button accent={C.primary} variant="outline" label="Cancel" onPress={() => setRule(null)} />
          </View>
        </Section>
      ) : null}

      {tab === 'suggestions' ? (
        suggestions.length === 0 ? <Section><Empty icon="bulb-outline" text={canReview ? 'No suggestions are waiting.' : 'You have not suggested anything yet.'} /></Section> : suggestions.map(x => {
          const changes = x.action === 'remove' ? [] : Object.keys(FIELDS).filter(k => (x.suggested?.[k] || '') !== (x.current?.[k] || ''));
          const [label, color] = OUTCOME[x.status] || [x.status, '#64748b'];
          return (
            <View key={x.id} style={st.item}>
              <View style={st.itemHead}>
                <Text style={st.itemTitle}>{x.action === 'remove' ? 'Remove' : x.current ? 'Change' : 'Add'}: {x.label}</Text>
                <Text style={[st.status, { color, textTransform: 'none' }]}>{label}</Text>
              </View>
              {canReview ? <Text style={ui.muted}>From {x.suggestedBy || 'Unknown'}</Text> : null}
              {x.action === 'remove' ? Object.keys(FIELDS).filter(k => x.current?.[k]).map(k => <Text key={k} style={ui.muted}>{FIELDS[k]}: {x.current[k]}</Text>) : null}
              {x.action === 'remove' ? <Text style={ui.muted}>Doctors would no longer be warned from this entry.</Text> : null}
              {changes.map(k => <Text key={k} style={ui.muted}>{FIELDS[k]}: {x.current ? `${x.current[k] || 'empty'} → ` : ''}<Text style={{ fontWeight: '800', color: '#0f172a' }}>{x.suggested?.[k] || 'empty'}</Text></Text>)}
              {x.note ? <Text style={ui.muted}>Reviewer: {x.note}</Text> : null}
              {x.status === 'pending' ? aiNote('suggestions', x.id) : null}
              {canReview && x.status === 'pending' ? (
                <>
                  <TextInput style={[ui.input, { marginTop: 8 }]} maxLength={300} placeholder="Note to them (optional)" placeholderTextColor="#94a3b8"
                    value={notes[x.id] || ''} onChangeText={(v) => setNotes({ ...notes, [x.id]: v })} />
                  <View style={st.actions}>
                    <Button accent={C.primary} label="Approve" disabled={busy === x.id} onPress={() => decide(x.id, true)} />
                    <Button accent={C.primary} variant="outline" label="Decline" disabled={busy === x.id} onPress={() => decide(x.id, false)} />
                  </View>
                </>
              ) : null}
            </View>
          );
        })
      ) : tab === 'drugs' ? (
        drugs.length === 0 ? <Section><Empty icon="library-outline" text={q ? 'No medicines match.' : 'No medicines yet.'} /></Section> : drugs.map(d => (
          <View key={d.id} style={st.item}>
            <View style={st.itemHead}>
              <Text style={st.itemTitle}>{d.generic_name}</Text>
              <StatusText s={d.status} by={d.reviewed_by} />
            </View>
            {d.drug_class || d.brand_names ? <Text style={ui.muted}>{[d.drug_class, d.brand_names].filter(Boolean).join(' · ')}</Text> : null}
            <Text style={ui.muted}>Allergy words: {d.allergy_terms || '—'}{d.cross_reactive_terms ? ` · cross: ${d.cross_reactive_terms}` : ''}</Text>
            <Text style={ui.muted}>Reference dosing: {d.reference_dosing || 'not written yet'}</Text>
            {d.status !== 'retired' ? aiNote('drugs', d.id) : null}
            <View style={st.actions}>
              <Button accent={C.primary} variant="outline" label={canReview ? 'Edit' : 'Suggest change'} onPress={() => open(setDrug, {
                genericName: d.generic_name, brandNames: d.brand_names || '', drugClass: d.drug_class || '', allergyTerms: d.allergy_terms || '',
                crossReactiveTerms: d.cross_reactive_terms || '', referenceDosing: d.reference_dosing || '', notes: d.notes || '',
              })} />
              {canReview && d.status !== 'approved' ? <Button accent={C.primary} label="Approve" onPress={() => review('drugs', d.id, 'approved')} /> : null}
              {d.status !== 'retired' ? <Button accent={C.primary} variant="danger" label={canReview ? 'Remove' : 'Suggest removal'} onPress={() => review('drugs', d.id, 'retired')} /> : null}
            </View>
          </View>
        ))
      ) : (
        rules.length === 0 ? <Section><Empty icon="git-compare-outline" text={q ? 'No interactions match.' : 'No interactions yet.'} /></Section> : rules.map(r => (
          <View key={r.id} style={st.item}>
            <View style={st.itemHead}>
              <Text style={st.itemTitle}>{r.subject_a} + {r.subject_b}</Text>
              <StatusText s={r.status} by={r.reviewed_by} />
            </View>
            <Text style={[st.status, { color: r.severity === 'moderate' ? '#7a5b06' : '#8f1d17' }]}>{r.severity}</Text>
            <Text style={ui.muted}>{r.effect}{r.advice ? ` — ${r.advice}` : ''}</Text>
            {r.status !== 'retired' ? aiNote('interactions', r.id) : null}
            <View style={st.actions}>
              <Button accent={C.primary} variant="outline" label={canReview ? 'Edit' : 'Suggest change'} onPress={() => open(setRule, {
                subjectA: r.subject_a, subjectB: r.subject_b, severity: r.severity, effect: r.effect || '', advice: r.advice || '',
              })} />
              {canReview && r.status !== 'approved' ? <Button accent={C.primary} label="Approve" onPress={() => review('interactions', r.id, 'approved')} /> : null}
              {r.status !== 'retired' ? <Button accent={C.primary} variant="danger" label={canReview ? 'Remove' : 'Suggest removal'} onPress={() => review('interactions', r.id, 'retired')} /> : null}
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  item: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e8edf3', padding: 14, gap: 4 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: '#0f172a' },
  status: { fontSize: 12, fontWeight: '800', textTransform: 'capitalize' },
  aiNote: { fontSize: 13, lineHeight: 19, color: '#334155', borderRadius: 10, padding: 10, marginTop: 6, overflow: 'hidden' },
  aiAsk: { fontSize: 13, fontWeight: '800', marginTop: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  sevRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  sev: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  sevText: { fontSize: 12, fontWeight: '700', color: '#475569' },
});
