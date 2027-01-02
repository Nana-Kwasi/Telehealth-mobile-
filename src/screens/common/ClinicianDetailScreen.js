import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { api, getStoredUserId } from '../../services/apiClient';
import { PersonPhoto } from '../../components/CareCardMobile';
import ClinicianStatusBadge from '../../components/ClinicianStatusBadge';
import { channelText, clinicianDetail, dayText, plural, timeText, visitState } from '../../utils/clinicianDetail';

const INK = '#10233b';
const SOFT = '#55647a';
const TONES = { blue: ['#e8f1fb', '#14508c'], green: ['#e6f6ec', '#12602f'], amber: ['#fdf2dc', '#8a4b09'], rose: ['#fdebec', '#9d1c2a'], violet: ['#f0ebfd', '#5630ab'], slate: ['#eef2f7', '#3c4c62'] };
const TABS = [['overview', 'Overview'], ['about', 'Background'], ['history', 'Our history'], ['times', 'Availability'], ['reviews', 'Ratings']];

const Card = ({ title, sub, children, action, color }) => (
  <View style={s.card}>
    {title ? (
      <View style={s.cardHead}>
        <View style={{ flex: 1 }}><Text style={s.cardTitle} accessibilityRole="header">{title}</Text>{sub ? <Text style={s.cardSub}>{sub}</Text> : null}</View>
        {action ? <TouchableOpacity onPress={action.onPress} hitSlop={8} accessibilityRole="button"><Text style={[s.link, { color }]}>{action.label}</Text></TouchableOpacity> : null}
      </View>
    ) : null}
    {children}
  </View>
);
const Empty = ({ icon, text, color }) => <View style={s.empty}><MaterialCommunityIcons name={icon} size={30} color={color} /><Text style={s.emptyText}>{text}</Text></View>;
const Tag = ({ label, tone }) => <View style={[s.tag, { backgroundColor: TONES[tone][0] }]}><Text style={[s.tagText, { color: TONES[tone][1] }]}>{label}</Text></View>;
const Chips = ({ list }) => <View style={s.chips}>{list.map((x) => <View key={x} style={s.chip}><Text style={s.chipText}>{x}</Text></View>)}</View>;
const Facts = ({ rows }) => rows.map(([k, v], i) => <View key={k} style={[s.fact, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}><Text style={s.factKey}>{k}</Text><Text style={s.factValue}>{v}</Text></View>);
const Row = ({ icon, tone, title, sub, tag, first }) => (
  <View style={[s.row, first && { borderTopWidth: 0, paddingTop: 0 }]}>
    <View style={[s.rowIcon, { backgroundColor: TONES[tone][0] }]}><MaterialCommunityIcons name={icon} size={19} color={TONES[tone][1]} /></View>
    <View style={{ flex: 1 }}><Text style={s.rowTitle}>{title}</Text>{sub ? <Text style={s.rowSub}>{sub}</Text> : null}</View>
    {tag}
  </View>
);
const Stars = ({ value, size = 16, onPick }) => (
  <View style={{ flexDirection: 'row', gap: onPick ? 8 : 2 }} accessibilityLabel={onPick ? undefined : `${value} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => {
      const icon = <Ionicons key={n} name={n <= Math.round(value) ? 'star' : 'star-outline'} size={size} color={n <= Math.round(value) ? '#e0a02c' : '#a9b6c6'} />;
      return onPick ? <TouchableOpacity key={n} onPress={() => onPick(n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={plural(n, 'star')}>{icon}</TouchableOpacity> : icon;
    })}
  </View>
);

/** Everything a patient or client can know about the doctor or therapist looking after them. */
export default function ClinicianDetailScreen({ route, navigation, kind }) {
  const doctor = kind === 'doctor';
  const id = route.params?.doctorId || route.params?.therapistId;
  const color = doctor ? '#1e6bb8' : '#2f7d43';
  const [profile, setProfile] = useState(null);
  const [care, setCare] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('overview');
  const page = useRef(null), tabRow = useRef(null), headEnd = useRef(0), at = useRef(0), tabLeft = useRef({});
  // A new tab starts at its top, with its name in view.
  const openTab = (k) => {
    setTab(k);
    tabRow.current?.scrollTo({ x: Math.max(0, (tabLeft.current[k] || 0) - 90) });
    if (at.current > headEnd.current) page.current?.scrollTo({ y: headEnd.current, animated: false });
  };

  useLayoutEffect(() => { navigation.setOptions({ title: doctor ? 'Your doctor' : 'Your therapist' }); }, [navigation, doctor]);

  const load = useCallback(async () => {
    setFailed(false);
    const [p, c] = await Promise.allSettled([api(`/api/v1/${doctor ? 'doctors' : 'therapists'}/${id}`), api(`/api/v1/care/my-clinician/${id}`)]);
    if (p.status === 'rejected' || !p.value) { setFailed(true); return; }
    setProfile(p.value);
    setCare(c.status === 'fulfilled' && c.value ? c.value : {});
  }, [id, doctor]);
  useEffect(() => { load(); }, [load]);

  if (failed) return <View style={s.centre}><Empty icon="wifi-alert" color={color} text="These details could not be loaded. Check your internet and try again." /><TouchableOpacity style={[s.btn, { backgroundColor: color }]} onPress={load}><Text style={s.btnText}>Try again</Text></TouchableOpacity></View>;
  if (!profile || !care) return <View style={s.centre}><ActivityIndicator size="large" color={color} /></View>;

  const d = clinicianDetail(kind, profile, care);
  const visit = doctor ? 'visit' : 'session';
  const book = () => (doctor ? navigation.navigate('MedicalMain', { screen: 'MedicalAppointments', params: { book: true } }) : navigation.navigate('Main', { screen: 'Schedule' }));
  const message = () => (doctor ? navigation.navigate('MedicalMain', { screen: 'MedicalMessages' }) : navigation.navigate('Main', { screen: 'Messages' }));
  const visitRow = (v, i) => {
    const [label, tone] = visitState(v);
    return <Row key={v.id} first={i === 0} icon="calendar-clock" tone={tone} title={`${dayText(v.at)}, ${timeText(v.at)}`} sub={`${channelText(v, doctor)}${v.minutes ? `, ${v.minutes} minutes` : ''}`} tag={<Tag label={label} tone={tone} />} />;
  };
  const numbers = [
    ...(d.lookingAfter == null ? [] : [[doctor ? 'Patients now' : 'Clients now', d.lookingAfter, 'account-group', '#1e6bb8']]),
    [`Your ${visit}s`, d.done, 'check-circle-outline', '#15803d'],
    ['Rating', d.reviews.average ? Number(d.reviews.average).toFixed(1) : '—', 'star-outline', '#b7791f'],
    ['Experience', d.years ? plural(d.years, 'yr') : '—', 'briefcase-outline', '#6d3fd0'],
  ];
  const bookLink = { label: 'Book', onPress: book };

  return (
    <ScrollView ref={page} onScroll={(e) => { at.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={32} style={s.page} contentContainerStyle={s.content} stickyHeaderIndices={[1]} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={color} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <View onLayout={(e) => { headEnd.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; }} style={[s.card, s.head]}>
        <View style={s.headRow}>
          <PersonPhoto name={d.name} photo={d.photo} size={88} color={color} />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{d.name}</Text>
            <Text style={s.role}>{d.role}</Text>
            {d.reviews.average ? <View style={s.meta}><Stars value={Number(d.reviews.average)} size={14} /><Text style={s.metaText}>{plural(d.reviews.count, 'rating')}</Text></View> : null}
            {d.licence.some(([k]) => k === 'Licence number') ? <View style={s.meta}><Ionicons name="shield-checkmark" size={15} color={color} /><Text style={s.metaText}>Licensed</Text></View> : null}
            <ClinicianStatusBadge status={d.status} />
          </View>
        </View>
        <View style={s.btns}>
          <TouchableOpacity style={[s.btn, { backgroundColor: color, flex: 1 }]} onPress={book} accessibilityRole="button"><MaterialCommunityIcons name="calendar-plus" size={19} color="#fff" /><Text style={s.btnText}>Book a {visit}</Text></TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.btnQuiet, { flex: 1 }]} onPress={message} accessibilityRole="button"><MaterialCommunityIcons name="message-text-outline" size={19} color={INK} /><Text style={[s.btnText, { color: INK }]}>Message</Text></TouchableOpacity>
        </View>
      </View>

      <View style={s.tabsWrap}>
        <ScrollView ref={tabRow} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {TABS.map(([k, label]) => (
            <TouchableOpacity key={k} onLayout={(e) => { tabLeft.current[k] = e.nativeEvent.layout.x; }} style={[s.tab, tab === k && { backgroundColor: color, borderColor: color }]} onPress={() => openTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text style={[s.tabText, tab === k && { color: '#fff' }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={s.body}>
        {tab === 'overview' ? <>
          <View style={s.numbers}>{numbers.map(([label, value, icon, c]) => (
            <View key={label} style={s.number}><MaterialCommunityIcons name={icon} size={22} color={c} /><Text style={s.numberValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text><Text style={s.numberLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text></View>
          ))}</View>
          <Card title={`Next ${visit}`} color={color} action={d.upcoming.length ? undefined : bookLink}>{d.upcoming.length ? visitRow(d.upcoming[0], 0) : <Empty icon="calendar-blank-outline" color={color} text="Nothing booked." />}</Card>
          <Card title="About">{d.bio ? <Text style={s.para}>{d.bio}</Text> : <Empty icon="account-outline" color={color} text="No introduction has been added yet." />}</Card>
          {d.specialties.length ? <Card title="Helps with"><Chips list={d.specialties} /></Card> : null}
          <Card title="Good to know">{d.practice.length ? <Facts rows={d.practice} /> : <Empty icon="information-outline" color={color} text="Practice details have not been added yet." />}</Card>
          {d.contact.phone || d.contact.email ? (
            <Card title="Contact">
              {[['phone', d.contact.phone, d.contact.phone && `tel:${d.contact.phone.replace(/[^+\d]/g, '')}`], ['email-outline', d.contact.email, `mailto:${d.contact.email}`]].filter(([, v]) => v).map(([icon, v, url]) => (
                <TouchableOpacity key={icon} style={s.contact} onPress={() => Linking.openURL(url).catch(() => {})} accessibilityRole="link"><MaterialCommunityIcons name={icon} size={20} color={color} /><Text style={[s.contactText, { color }]}>{v}</Text></TouchableOpacity>
              ))}
            </Card>
          ) : null}
        </> : null}

        {tab === 'about' ? <>
          {d.background.length ? d.background.map(([k, v]) => <Card key={k} title={k}><Text style={s.para}>{v}</Text></Card>) : <Card title="Background"><Empty icon="school-outline" color={color} text="Education and work history have not been added yet." /></Card>}
          <Card title="Licence" sub="You can check this with the licensing body"><Facts rows={d.licence} /></Card>
          {d.approaches.length ? <Card title="How they work"><Chips list={d.approaches} /></Card> : null}
          {d.languages.length ? <Card title="Languages"><Chips list={d.languages} /></Card> : null}
        </> : null}

        {tab === 'history' ? <>
          <Card title="Booked" color={color} action={bookLink}>{d.upcoming.length ? d.upcoming.map(visitRow) : <Empty icon="calendar-blank-outline" color={color} text="Nothing booked." />}</Card>
          <Card title={`Past ${visit}s`} sub={d.since ? `First ${visit} on ${dayText(d.since)}` : undefined}>{d.past.length ? d.past.map(visitRow) : <Empty icon="history" color={color} text={`Your past ${visit}s will be listed here.`} />}</Card>
          {doctor ? null : <Card title="Your goals">{(care.goals || []).length ? care.goals.map((g, i) => (
            <View key={g.id} style={[s.row, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}><View style={{ flex: 1 }}><Text style={s.rowTitle}>{g.title}</Text><View style={s.bar}><View style={[s.barFill, { width: `${Math.min(100, Number(g.progress) || 0)}%`, backgroundColor: color }]} /></View></View><Text style={s.rowTitle}>{Number(g.progress) || 0}%</Text></View>
          )) : <Empty icon="target" color={color} text="Goals your therapist sets with you appear here." />}</Card>}
          {doctor || (care.prescriptions || []).length ? <Card title="Medicines prescribed">{(care.prescriptions || []).length ? care.prescriptions.slice(0, 8).map((r, i) => <Row key={r.id} first={i === 0} icon="pill" tone="violet" title={r.medication} sub={[r.dosage, dayText(r.at)].filter(Boolean).join(', ')} />) : <Empty icon="pill" color={color} text="Medicines this doctor prescribes for you appear here." />}</Card> : null}
          {doctor || (care.tests || []).length ? <Card title="Tests and scans asked for">{(care.tests || []).length ? care.tests.slice(0, 8).map((t, i) => {
            const done = /complete/i.test(t.status); const off = /reject|cancel/i.test(t.status);
            return <Row key={t.id} first={i === 0} icon="flask-outline" tone="blue" title={t.name || (t.type === 'scan' ? 'Scan' : 'Lab test')} sub={dayText(t.at)} tag={<Tag label={done ? 'Done' : off ? 'Cancelled' : 'In progress'} tone={done ? 'green' : off ? 'rose' : 'blue'} />} />;
          }) : <Empty icon="flask-outline" color={color} text="Tests this doctor asks for appear here." />}</Card> : null}
        </> : null}

        {tab === 'times' ? <>
          <Card title="Open times" sub={d.hours ? `Usually works ${d.hours}` : undefined} color={color} action={bookLink}>
            {d.freeDays.length ? d.freeDays.map((x, i) => <View key={x.day} style={i ? { marginTop: 14 } : null}><Text style={[s.rowTitle, { marginBottom: 7 }]}>{x.day}</Text><Chips list={x.times} /></View>)
              : <Empty icon="calendar-search" color={color} text={doctor ? 'No open times are listed. You can still ask for a day and the doctor will reply.' : 'Pick a day on the booking page to see the free times.'} />}
          </Card>
          <Card title="Days away">{d.away.length ? d.away.map((x) => <Text key={x} style={s.para}>{x}</Text>) : <Empty icon="beach" color={color} text="No time off planned." />}</Card>
        </> : null}

        {tab === 'reviews' ? <Reviews d={d} doctor={doctor} id={id} color={color} reload={load} /> : null}
      </View>
    </ScrollView>
  );
}

function Reviews({ d, doctor, id, color, reload }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const send = async () => {
    if (!rating) { setNote('Choose the number of stars first.'); return; }
    setBusy(true); setNote('');
    try { await api(`/api/v1/doctors/${id}/reviews`, { method: 'POST', body: { patientId: await getStoredUserId(), rating, comment: comment.trim() } }); await reload(); }
    catch (e) { setNote(e?.message || 'Your rating could not be saved. Please try again.'); }
    finally { setBusy(false); }
  };
  return <>
    <Card title="Overall">
      {d.reviews.average ? <View style={s.score}><Text style={s.scoreText}>{Number(d.reviews.average).toFixed(1)}</Text><View style={{ gap: 4 }}><Stars value={Number(d.reviews.average)} size={19} /><Text style={s.rowSub}>from {plural(d.reviews.count, 'rating')}</Text></View></View>
        : <Empty icon="star-outline" color={color} text={doctor ? 'The average appears after the first rating.' : 'The average appears once enough clients have rated, so nobody can be picked out.'} />}
    </Card>
    {d.reviews.canReview ? (
      <Card title={`Rate ${d.name}`} sub="Your name is not shown">
        <Stars value={rating} size={32} onPick={setRating} />
        <TextInput style={s.input} value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="Anything to add? (optional)" placeholderTextColor="#66758a" accessibilityLabel="Your comment" />
        {note ? <Text style={s.note}>{note}</Text> : null}
        <TouchableOpacity style={[s.btn, { backgroundColor: color }, busy && { opacity: 0.6 }]} onPress={send} disabled={busy}><Text style={s.btnText}>{busy ? 'Sending…' : 'Send rating'}</Text></TouchableOpacity>
      </Card>
    ) : null}
    <Card title={doctor ? 'What patients say' : 'Your ratings'} sub={doctor ? 'Names are never shown' : 'Only you can see what you wrote'}>
      {d.reviews.rows.length ? d.reviews.rows.map((r, i) => (
        <View key={`${r.at}${i}`} style={[s.review, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}><View style={s.meta}><Stars value={r.rating} /><Text style={s.rowSub}>{dayText(r.at)}{doctor && r.mine ? ', by you' : ''}</Text></View>{r.comment ? <Text style={[s.para, { marginTop: 5 }]}>{r.comment}</Text> : null}</View>
      )) : <Empty icon="comment-text-outline" color={color} text={doctor ? 'No ratings yet.' : 'After a session you can rate how it went. Your ratings are kept here.'} />}
    </Card>
  </>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f5f5' },
  content: { paddingBottom: 48 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#f5f5f5' },
  body: { paddingHorizontal: 16, gap: 12 },
  card: { borderRadius: 22, backgroundColor: '#ffffff', padding: 17, boxShadow: '0px 4px 14px rgba(19,50,90,0.07)' },
  head: { margin: 16, marginBottom: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  name: { fontSize: 21, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4, color: INK },
  role: { fontSize: 14.5, color: SOFT, marginTop: 2, marginBottom: 3 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
  metaText: { fontSize: 13, fontWeight: '600', color: '#3c4c62' },
  btns: { flexDirection: 'row', gap: 9, marginTop: 16 },
  btn: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16, borderRadius: 15 },
  btnQuiet: { backgroundColor: '#eef2f7' },
  btnText: { fontSize: 14.5, fontWeight: '700', color: '#ffffff' },
  tabsWrap: { backgroundColor: '#f5f5f5', marginBottom: 2 },
  tabs: { gap: 7, paddingHorizontal: 16, paddingVertical: 10 },
  tab: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e3eaf3' },
  tabText: { fontSize: 14, fontWeight: '700', color: '#3c4c62' },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  number: { flexGrow: 1, flexBasis: '45%', borderRadius: 19, backgroundColor: '#ffffff', padding: 14, boxShadow: '0px 4px 14px rgba(19,50,90,0.07)' },
  numberValue: { fontSize: 23, fontWeight: '800', letterSpacing: -0.4, color: INK, marginTop: 6 },
  numberLabel: { fontSize: 13, color: SOFT, marginTop: 1 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 13 },
  cardTitle: { fontSize: 16.5, fontWeight: '800', letterSpacing: -0.2, color: INK },
  cardSub: { fontSize: 13, color: SOFT, marginTop: 2 },
  link: { fontSize: 14, fontWeight: '700' },
  para: { fontSize: 15, lineHeight: 23, color: '#2c3b50' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 11, backgroundColor: '#eff3f8' },
  chipText: { fontSize: 13.5, fontWeight: '600', color: '#26364b' },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#edf1f6' },
  factKey: { fontSize: 14, color: SOFT }, factValue: { flex: 1, fontSize: 14, fontWeight: '600', color: INK, textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#edf1f6' },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: INK }, rowSub: { fontSize: 13, color: SOFT, marginTop: 1 },
  tag: { borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }, tagText: { fontSize: 12, fontWeight: '700' },
  bar: { height: 7, borderRadius: 4, backgroundColor: '#edf1f6', overflow: 'hidden', marginTop: 8 }, barFill: { height: '100%', borderRadius: 4 },
  contact: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 11 }, contactText: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 12 }, emptyText: { maxWidth: 280, fontSize: 14, lineHeight: 20, textAlign: 'center', color: SOFT },
  score: { flexDirection: 'row', alignItems: 'center', gap: 16 }, scoreText: { fontSize: 42, fontWeight: '800', letterSpacing: -1, color: INK },
  input: { minHeight: 84, marginVertical: 14, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#c9d4e2', fontSize: 15, color: INK, textAlignVertical: 'top' },
  note: { fontSize: 13.5, color: '#9d1c2a', marginBottom: 10 },
  review: { paddingVertical: 13, borderTopWidth: 1, borderTopColor: '#edf1f6' },
});
