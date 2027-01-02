import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { api } from '../../services/apiClient';
import LocationSummaryCardMobile from '../LocationSummaryCardMobile';
import WeatherCardMobile from '../WeatherCardMobile';
import { Alert, CentrePage, DayBars, Facts, Line, Nothing, Numbers, Panel, Ranked, Shortcuts, Steps } from '../provider/CentreHome';
import { plural } from '../../utils/clinicianDetail';
import { PRIORITY, STAGES, diagRoutes, fmtDateTime, fmtHours, money } from './diagUi';

/** Today's opening hours, from the centre's own settings. */
function hoursToday({ open24h, hours } = {}) {
  if (open24h) return 'All day';
  const d = hours?.[['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()]];
  if (!d) return 'Not set';
  return d.closed ? 'Closed today' : d.open && d.close ? `${d.open} to ${d.close}` : 'Not set';
}

/** Lab / scan home on the phone, for the centre and its branches. Twin of web DiagOverview. */
export default function DiagDashboardMobile({ type = 'lab', profile, isBranch }) {
  const navigation = useNavigation();
  const lab = type === 'lab';
  const color = lab ? '#0e7490' : '#6d3fd0';
  const noun = lab ? 'test' : 'scan';
  const routes = diagRoutes(type, isBranch);
  const prefix = `${lab ? 'Lab' : 'Scan'}${isBranch ? 'Branch' : ''}`;
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [centre, setCentre] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setError(''); setData(await api(`/api/v1/diagnostics/operations/dashboard?days=${days}`)); }
    catch (e) { setError(e?.message || 'Your orders could not be loaded. Pull down to try again.'); }
    finally { setRefreshing(false); }
  }, [days]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { api('/api/v1/diagnostics/operations/settings').then(setCentre).catch(() => {}); }, []);

  const go = (name, params) => () => navigation.navigate(name, params);
  const orders = go(routes.orders);
  const open = (r) => go(routes.detail, { orderId: r.orderId });
  const t = data?.totals || {};
  const nextUp = data?.nextUp || data?.overdue || [];
  const upload = data?.toUpload || { count: 0, rows: [] };
  const results = data?.recentResults || [];
  const critical = data?.results?.criticalInRange || 0;
  const before = data?.previous;
  const hourly = data?.hourly || [];
  const peak = hourly.some(Boolean) ? `${String(hourly.indexOf(Math.max(...hourly))).padStart(2, '0')}:00` : '—';
  const onTime = data?.tat?.avgHours ? data.tat.withinTargetPct ?? 0 : null;
  const line = !data ? error || 'Getting today’s work…'
    : !t.open ? `No ${noun}s are waiting. New orders appear here as doctors send them.`
      : `${plural(t.open, `${noun} is`, `${noun}s are`)} open${t.urgentOpen ? `, ${t.urgentOpen} urgent` : ''}${t.overdue ? `, ${t.overdue} running late` : ', all on time'}.`;
  const steps = lab
    ? [['PENDING', 'To collect', 'amber'], ['SAMPLE_COLLECTED', 'Collected', 'blue'], ['IN_PROGRESS', 'Testing', 'violet'], ['COMPLETED', 'Done', 'green']]
    : [['PENDING', 'To book', 'amber'], ['SCHEDULED', 'Booked', 'violet'], ['IN_PROGRESS', 'Scanning', 'blue'], ['COMPLETED', 'Done', 'green']];

  return (
    <CentrePage name={isBranch ? profile?.branchName : profile?.labName || profile?.centerName || profile?.name} line={line} color={color} tint={lab ? '#dff2f5' : '#eee8fc'}
      loading={!data && !error} refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }}
      actions={[{ icon: 'clipboard-list-outline', label: isBranch ? 'Worklist' : 'All orders', go: orders }, { icon: 'account-check-outline', label: 'Check in', go: go(routes.verify) }]}>
      {critical ? <Alert title={`${plural(critical, 'critical result')} in ${days} days`} text="The doctor was told automatically. Call them too if your rules ask for it." go={data.critical?.[0] ? open(data.critical[0]) : go(routes.results)} /> : null}

      <Panel title="Where the work is" sub="Press a step to open the list">
        <Steps items={steps.map(([k, label, tone]) => ({ label, tone, value: data?.stages?.[k] ?? 0, go: orders }))} />
      </Panel>

      <Panel title="Quick actions">
        <Shortcuts items={[
          { icon: 'clipboard-list-outline', label: isBranch ? 'Worklist' : 'Orders', tone: 'blue', badge: t.open, go: orders },
          { icon: 'account-check-outline', label: 'Check in', tone: 'green', go: go(routes.verify) },
          { icon: 'cloud-upload-outline', label: 'Results', tone: 'amber', badge: upload.count, go: go(routes.results) },
          { icon: 'tag-multiple-outline', label: 'Prices', tone: 'violet', go: go(routes.catalog) },
          ...(isBranch ? [] : [{ icon: 'office-building-outline', label: 'Branches', tone: 'teal', go: go(routes.branches) }]),
          { icon: 'shield-check-outline', label: 'Claims', tone: 'teal', go: go(`${prefix}InsuranceClaims`) },
          { icon: 'clipboard-check-outline', label: 'Approvals', tone: 'green', go: go(`${prefix}Preauth`) },
          { icon: 'chart-bar', label: 'Reports', tone: 'blue', go: go(`${prefix}Reports`) },
          ...(isBranch ? [{ icon: 'cog-outline', label: 'Settings', tone: 'slate', go: go(`${prefix}Preferences`) }] : []),
        ]} />
      </Panel>

      <Numbers items={[
        { icon: 'inbox-arrow-down', tone: 'blue', label: 'Received today', note: `${t.inRange ?? 0} in ${days} days`, value: data?.today?.received ?? '—', go: orders },
        { icon: 'check-circle-outline', tone: 'green', label: 'Finished today', note: `${t.completedInRange ?? 0} in ${days} days`, value: data?.today?.completed ?? '—', go: orders },
        { icon: 'clock-outline', tone: 'violet', label: 'Usual time', note: onTime == null ? 'nothing finished yet' : `${onTime}% on time`, value: fmtHours(data?.tat?.medianHours) },
        { icon: 'wallet-outline', tone: 'teal', label: 'Earned', note: `finished, ${days} days`, value: money(data?.revenue?.completedValue, data?.revenue?.currency || 'GHS').replace(/\.00$/, ''), go: go(`${prefix}Reports`) },
      ]} />

      <Panel title="Do these next" sub="Urgent first, then the closest to running late" more={nextUp.length ? orders : undefined} color={color}>
        {nextUp.length ? nextUp.slice(0, 6).map((r, i) => {
          const late = r.ageHours > r.targetHours;
          const urgent = PRIORITY[r.priority] && r.priority !== 'ROUTINE' ? PRIORITY[r.priority].label : '';
          return <Line key={r.orderId} first={i === 0} icon={lab ? 'test-tube' : 'radiology-box-outline'} tone={urgent ? 'rose' : 'blue'} go={open(r)} title={r.patientName || 'Patient'}
            sub={[urgent, r.testType, r.checkedIn ? 'patient is here' : STAGES[r.status]?.label, !isBranch && r.branchName].filter(Boolean).join(', ')}
            tag={late ? `${fmtHours(r.ageHours - r.targetHours)} late` : `${fmtHours(r.targetHours - r.ageHours)} left`} tagTone={late ? 'rose' : r.ageHours > r.targetHours * 0.75 ? 'amber' : 'green'} />;
        }) : <Nothing icon="check-circle-outline" color={color} text={`No open ${noun}s. You are up to date.`} />}
      </Panel>

      <Panel title={lab ? 'Results to upload' : 'Reports to upload'} sub="Finished, but the doctor cannot see them yet" more={upload.rows.length ? go(routes.results) : undefined} color={color}>
        {upload.rows.length ? upload.rows.slice(0, 4).map((r, i) => <Line key={r.orderId} first={i === 0} icon="cloud-upload-outline" tone="amber" go={open(r)} title={r.patientName || 'Patient'} sub={`${r.testType}, done ${fmtDateTime(r.completedAt)}`} />)
          : <Nothing icon="check-circle-outline" color={color} text="Every finished result has been sent." />}
      </Panel>

      {lab ? null : (
        <Panel title="Coming up" sub="Booked scans">
          {data?.upcoming?.length ? data.upcoming.slice(0, 4).map((r, i) => <Line key={r.orderId} first={i === 0} icon="calendar-clock" tone="violet" go={open(r)} title={r.patientName || 'Patient'} sub={`${r.testType}, ${fmtDateTime(r.scheduledAt)}`} />)
            : <Nothing icon="calendar-blank-outline" color={color} text="No scans booked. Give patients a time from the worklist." />}
        </Panel>
      )}

      <Panel title={`Orders, last ${days} days`} sub={before ? (t.inRange === before.received ? 'Same as the period before' : `${Math.abs(t.inRange - before.received)} ${t.inRange > before.received ? 'more' : 'fewer'} than the ${days} days before`) : undefined}>
        <View style={st.range}>{[7, 14, 30].map((n) => (
          <TouchableOpacity key={n} style={[st.rangeBtn, days === n && { backgroundColor: color }]} onPress={() => setDays(n)} accessibilityRole="button" accessibilityState={{ selected: days === n }}><Text style={[st.rangeText, days === n && { color: '#fff' }]}>{n} days</Text></TouchableOpacity>
        ))}</View>
        {(data?.series || []).some((d) => d.received || d.completed)
          ? <DayBars color={color} a="Received" b="Finished" days={data.series.map((r) => ({ label: new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), a: r.received, b: r.completed }))} />
          : <Nothing icon="chart-bar" color={color} text="Your daily numbers appear here after the first order." />}
      </Panel>

      <Panel title="Latest results" more={results.length ? go(routes.results) : undefined} color={color}>
        {results.length ? results.slice(0, 5).map((r, i) => <Line key={r.resultId} first={i === 0} go={open(r)} title={r.patientName || 'Patient'} sub={`${r.testType}, ${r.seenByDoctor ? 'seen by the doctor' : 'with the doctor'}`} tag={r.critical ? 'Critical' : r.abnormal ? 'Abnormal' : 'Sent'} tagTone={r.critical ? 'rose' : r.abnormal ? 'amber' : 'green'} />)
          : <Nothing icon="file-document-outline" color={color} text="Results you upload are listed here." />}
      </Panel>

      <Panel title={`Most asked-for ${noun}s`} sub={`Last ${days} days`}>
        {data?.testMix?.length ? <Ranked rows={data.testMix.slice(0, 6)} color={color} /> : <Nothing icon="microscope" color={color} text="What doctors ask for most appears here." />}
      </Panel>
      <Panel title="Doctors sending patients" sub={`Last ${days} days`}>
        {data?.topDoctors?.length ? <Ranked rows={data.topDoctors.map((d) => ({ ...d, name: `Dr. ${d.name.replace(/^dr\.?\s+/i, '')}` }))} color={color} /> : <Nothing icon="stethoscope" color={color} text="The doctors who send you the most patients appear here." />}
      </Panel>

      {!isBranch && data?.branches?.length ? (
        <Panel title="Branches" more={go(routes.branches)} color={color}>
          {data.branches.map((b, i) => <Line key={b.branchId || i} first={i === 0} icon="office-building-outline" tone="teal" go={b.branchId ? go(routes.branchDetail, { branchId: b.branchId }) : undefined} title={b.branchName || 'Unassigned'} sub={`${b.open} open, ${b.completed} finished`} tag={b.overdue ? `${b.overdue} late` : 'On time'} tagTone={b.overdue ? 'rose' : 'green'} />)}
        </Panel>
      ) : null}

      <Panel title={isBranch ? 'How the branch is doing' : 'How the centre is doing'}>
        <Facts rows={[
          ['Patients here now', data?.arrived ?? '—'],
          ['On time', onTime == null ? '—' : `${onTime}%`, onTime == null ? '' : onTime >= 80 ? 'green' : 'rose'],
          ['Turned away', `${data?.rejectionRatePct ?? 0}%`, data?.rejectionRatePct > 10 ? 'rose' : ''],
          ['Abnormal results', data?.results?.abnormalInRange ?? 0],
          ['Busiest hour', peak],
          ['Open today', hoursToday(centre?.settings)],
          ...(centre?.stats?.catalogItems == null ? [] : [[`${lab ? 'Tests' : 'Scans'} you offer`, centre.stats.catalogItems]]),
        ]} />
      </Panel>

      <LocationSummaryCardMobile profile={profile} onEdit={go(`${prefix}Settings`)} style={{ marginHorizontal: 0, marginTop: 0, marginBottom: 0 }} />
      <WeatherCardMobile profile={profile} strip />
    </CentrePage>
  );
}

const st = StyleSheet.create({
  range: { flexDirection: 'row', gap: 7, marginBottom: 14 },
  rangeBtn: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 11, backgroundColor: '#eff3f8' },
  rangeText: { fontSize: 13, fontWeight: '700', color: '#3c4c62' },
});
