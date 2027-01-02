import React, { useCallback, useEffect, useMemo, useState } from 'react';
import useReloadOnReturn from '../../hooks/useReloadOnReturn';
import { api } from '../../services/apiClient';
import LocationSummaryCardMobile from '../../components/LocationSummaryCardMobile';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import RoleAssistantMobile from '../../components/RoleAssistantMobile';
import { Alert, CentrePage, DayBars, Facts, Line, Nothing, Numbers, Panel, Ranked, Shortcuts, Steps } from '../../components/provider/CentreHome';
import { buildTransferRows } from '../../utils/pharmacyTransfers';
import { againstLastWeek, branchFigures, formatWait, toMillis } from '../../utils/branchFigures';
import { plural } from '../../utils/clinicianDetail';
import { eventLabel } from '../pharmacy-dashboard/PharmacyActivityScreen';

const COLOR = '#1e6bb8';
const STATUS = { sent: ['New', 'amber'], accepted: ['Accepted', 'blue'], partially_fulfilled: ['Preparing', 'violet'], ready: ['Ready', 'green'], delivered: ['Collected', 'slate'] };
const when = (ts) => { const ms = toMillis(ts); return ms ? new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
const list = (v) => (Array.isArray(v) ? v : v?.events || []);

/** Pharmacy branch home: what is waiting, what is late, and how the week is going. Twin of web BranchHome. */
export default function BranchHomeScreen({ profile, navigation }) {
  const [rxs, setRxs] = useState(null);
  const [events, setEvents] = useState([]);
  const [offers, setOffers] = useState([]);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const branchId = profile?.branchId || profile?.id;
  const orgId = profile?.pharmacyId || profile?.organizationId;
  const go = (name, params) => () => navigation.navigate(name, params);

  const load = useCallback(async () => {
    // The pharmacy's whole list also holds transfers on their way to this branch.
    const [all, mine, ev, open] = await Promise.allSettled([
      orgId ? api(`/api/v1/medical/prescriptions/pharmacy/${orgId}`) : Promise.reject(new Error('no pharmacy')),
      api(`/api/v1/medical/prescriptions/branch/${branchId}`),
      api(`/api/v1/entity-operations/pharmacy/events?branchId=${branchId}&limit=20`),
      api('/api/v1/pharmacy/open-prescriptions'),
    ]);
    const merged = new Map();
    [all, mine].forEach((r) => { if (r.status === 'fulfilled') list(r.value).forEach((x) => merged.set(x.id, x)); });
    const gotNone = all.status === 'rejected' && mine.status === 'rejected';
    setFailed(gotNone);
    if (!gotNone) setRxs([...merged.values()]);
    if (ev.status === 'fulfilled') setEvents(list(ev.value).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)).slice(0, 5));
    if (open.status === 'fulfilled') setOffers(list(open.value));
    setRefreshing(false);
  }, [orgId, branchId]);
  useEffect(() => { load(); }, [load]);
  useReloadOnReturn(load);

  const f = useMemo(() => branchFigures(rxs, branchId), [rxs, branchId]);
  const toConfirm = useMemo(() => buildTransferRows(rxs || [], branchId).filter((t) => t.actionable).length, [rxs, branchId]);
  const late = f.attention.filter((a) => a.tone === 'rose').length;
  const queue = go('BranchPrescriptions');
  const openRx = (rx) => go('BranchRxOps', { rxId: rx.id });
  const line = failed ? 'Your prescriptions could not be loaded. Pull down to try again.'
    : rxs === null ? 'Getting today’s prescriptions…'
      : f.incoming + f.preparing + f.ready === 0 ? 'Nothing is waiting. New prescriptions appear here as doctors send them.'
        : `${[f.incoming ? `${plural(f.incoming, 'new prescription')} to accept` : '', f.preparing ? `${f.preparing} being prepared` : '', f.ready ? `${f.ready} ready to collect` : ''].filter(Boolean).join(', ')}.`;

  return (
    <>
      <CentrePage name={profile?.branchName || profile?.pharmacyName} line={line} color={COLOR} tint="#e4f0fb" loading={rxs === null && !failed}
        refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }}
        actions={[{ icon: 'qrcode-scan', label: 'Check a code', go: go('BranchWalkIn') }, { icon: 'inbox-arrow-down', label: 'Prescriptions', go: queue }]}>
        {late ? <Alert title={`${plural(late, 'prescription has', 'prescriptions have')} waited too long`} text="Patients may go elsewhere if these are not answered." go={queue} /> : null}

        <Panel title="Where the work is" sub="Press a step to open the list">
          <Steps items={[
            { label: 'New', value: f.incoming, tone: 'amber', go: queue }, { label: 'Preparing', value: f.preparing, tone: 'violet', go: queue },
            { label: 'Ready', value: f.ready, tone: 'green', go: queue }, { label: 'Collected', value: f.delivered, tone: 'slate', go: queue },
          ]} />
        </Panel>

        <Panel title="Quick actions">
          <Shortcuts items={[
            { icon: 'inbox-arrow-down', label: 'Prescriptions', tone: 'blue', badge: f.incoming, go: queue },
            { icon: 'qrcode-scan', label: 'Walk-in', tone: 'green', go: go('BranchWalkIn') },
            { icon: 'package-variant', label: 'Open to all', tone: 'amber', badge: offers.length, go: go('BranchOpen') },
            { icon: 'swap-horizontal', label: 'Transfers', tone: 'violet', badge: toConfirm, go: go('BranchTransfers') },
            { icon: 'shield-check-outline', label: 'Claims', tone: 'teal', go: go('BranchInsuranceClaims') },
            { icon: 'clipboard-check-outline', label: 'Approvals', tone: 'green', go: go('BranchPreauth') },
            { icon: 'chart-bar', label: 'Reports', tone: 'blue', go: go('BranchReports') },
            { icon: 'cog-outline', label: 'Settings', tone: 'slate', go: go('BranchPreferences') },
          ]} />
        </Panel>

        <Numbers items={[
          { icon: 'inbox-arrow-down', tone: 'amber', label: 'Received today', note: `${f.week.received} this week`, value: f.receivedToday, go: queue },
          { icon: 'check-circle-outline', tone: 'green', label: 'Collected today', note: `${f.week.delivered} this week`, value: f.deliveredToday, go: queue },
          { icon: 'clock-outline', tone: 'blue', label: 'Usual time', note: 'from sent to ready', value: f.typicalHours == null ? '—' : formatWait(f.typicalHours * 3600000) },
          { icon: 'swap-horizontal', tone: 'violet', label: 'To confirm', note: 'transfers to you', value: toConfirm, go: go('BranchTransfers') },
        ]} />

        <Panel title="Do these first" sub="Longest waits at the top" more={f.attention.length ? queue : undefined} color={COLOR}>
          {f.attention.length ? f.attention.slice(0, 5).map(({ rx, label, tone, wait }, i) => (
            <Line key={rx.id} first={i === 0} icon="account-outline" tone="blue" title={rx.patientName || 'Patient'} tag={label} tagTone={tone} go={openRx(rx)}
              sub={[plural((rx.medications || []).length, 'medicine'), `waiting ${formatWait(wait)}`].join(', ')} />
          )) : <Nothing icon="check-circle-outline" color={COLOR} text="Nothing needs you right now." />}
        </Panel>

        <Panel title="Last 14 days" sub={`Received this week: ${againstLastWeek(f.week.received, f.week.receivedBefore).toLowerCase()}`}>
          {f.days.some((d) => d.received || d.delivered) ? <DayBars color={COLOR} a="Received" b="Collected" days={f.days.map((d) => ({ label: d.label, a: d.received, b: d.delivered }))} />
            : <Nothing icon="chart-bar" color={COLOR} text="Your daily numbers appear here after the first prescription." />}
        </Panel>

        <Panel title="Open to any pharmacy" sub="First to take one prepares it" more={offers.length ? go('BranchOpen') : undefined} color={COLOR}>
          {offers.length ? offers.slice(0, 3).map((o, i) => (
            <Line key={o.id} first={i === 0} icon="pill" tone="amber" go={go('BranchOpen')} title={(o.medications || []).map((m) => m.name).filter(Boolean).join(', ') || 'Medicine'} sub={[o.patientCity, when(o.createdAt)].filter(Boolean).join(', ')} />
          )) : <Nothing icon="package-variant" color={COLOR} text="None near you right now. They appear when a patient lets any pharmacy answer." />}
        </Panel>

        <Panel title="Most asked for" sub="Last 30 days">
          {f.medicines.length ? <Ranked rows={f.medicines} color={COLOR} /> : <Nothing icon="pill" color={COLOR} text="The medicines doctors send most appear here, to help you stock up." />}
        </Panel>

        <Panel title="Medicines in open orders">
          <Facts rows={[['In stock', f.lines.available, f.lines.available ? 'green' : ''], ['Missing or being replaced', f.lines.missing, f.lines.missing ? 'rose' : ''], ['Not checked yet', f.lines.waiting]]} />
        </Panel>

        <Panel title="Latest prescriptions" more={f.recent.length ? queue : undefined} color={COLOR}>
          {f.recent.length ? f.recent.slice(0, 5).map((rx, i) => {
            const [label, tone] = STATUS[rx.pharmacyStatus || 'sent'] || STATUS.sent;
            return <Line key={rx.id} first={i === 0} title={rx.patientName || 'Patient'} sub={when(rx.updatedAt || rx.createdAt)} tag={label} tagTone={tone} go={openRx(rx)} />;
          }) : <Nothing icon="file-document-outline" color={COLOR} text="None yet." />}
        </Panel>

        <Panel title="Branch activity" more={events.length ? go('BranchActivity') : undefined} color={COLOR}>
          {events.length ? events.map((e, i) => <Line key={e.id} first={i === 0} icon="history" title={eventLabel(e.action || e.eventType)} sub={when(e.createdAt)} />)
            : <Nothing icon="history" color={COLOR} text="Actions your team takes are listed here." />}
        </Panel>

        <LocationSummaryCardMobile profile={profile} onEdit={go('BranchSettings')} style={{ marginHorizontal: 0, marginTop: 0, marginBottom: 0 }} />
        <WeatherCardMobile profile={profile} strip />
      </CentrePage>
      <RoleAssistantMobile kind="pharmacy" accent={COLOR} />
    </>
  );
}
