import { coordinate } from '../../utils/coordinate';
import useReloadOnReturn from '../../hooks/useReloadOnReturn';
import { visitDate } from '../../utils/visitDate';
import { toDateSafe } from '../../utils/dateDisplay';
import { IconBubbleMobile } from '../../components/EmptyStateMobile';
import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Dimensions, DeviceEventEmitter,
  Modal, TextInput, FlatList, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CalendarArt } from '../../components/HomeArt';
import { HeroDate, HomeHeading, HomeHero, HomePanel, StatCards, homeCard } from '../../components/MedicalHomeParts';
import { GlassSheen, glassCard } from '../../components/CareCardMobile';
import { Shortcuts } from '../../components/provider/CentreHome';
import DailyBriefCard from '../../components/DailyBriefCard';
import InboxTriageCard from '../../components/InboxTriageCard';
import { SessionsToReviewMobile } from '../../components/SessionTranscriptsMobile';
import { api, getStoredUserId } from '../../services/apiClient';
import { DoctorColors } from '../../constants/colors';
import { enrichPatientNames } from '../../utils/doctorUtils';
import { dedupePatientPharmacies, hasPatientPharmacy } from '../../utils/patientPharmacyDedupe';
import { LineChart } from 'react-native-chart-kit';
import Svg, { Circle, G } from 'react-native-svg';
import LocationSummaryCardMobile from '../../components/LocationSummaryCardMobile';
import AiAssistantFab from '../../components/AiAssistantFab';

import FaqSection from '../../components/FaqSection';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import PharmacyMatch from '../../components/PharmacyMatch';
const TODAY = new Date().toISOString().split('T')[0];
// The local date, for "is this day in the past": TODAY above is UTC.
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const SCREEN_W = Dimensions.get('window').width;

const STATUS_COLORS = {
  pending:   { bg: '#fffbeb', text: '#c2410c', icon: 'time-outline',           dot: '#f59e0b' },
  confirmed: { bg: '#f0fdf4', text: '#0f5628', icon: 'checkmark-circle-outline', dot: '#22c55e' },
  completed: { bg: '#f1f5f9', text: '#475569', icon: 'star-outline',            dot: '#6366f1' },
  cancelled: { bg: '#fff1f2', text: '#be123c', icon: 'close-circle-outline',    dot: '#ef4444' },
};

function toDateStr(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ── Donut chart using react-native-svg ──
const DONUT_SIZE = 130;
const DONUT_STROKE = 26;
const DONUT_R = (DONUT_SIZE - DONUT_STROKE) / 2;
const DONUT_CX = DONUT_SIZE / 2;
const DONUT_CY = DONUT_SIZE / 2;
const DONUT_C = 2 * Math.PI * DONUT_R;

function DonutChart({ segments }) {
  const total = segments.reduce((s, d) => s + d.value, 0);
  if (total === 0) return (
    <Svg width={DONUT_SIZE} height={DONUT_SIZE}>
      <Circle cx={DONUT_CX} cy={DONUT_CY} r={DONUT_R} fill="none" stroke="#e2e8f0" strokeWidth={DONUT_STROKE} />
    </Svg>
  );
  let cumLen = 0;
  return (
    <Svg width={DONUT_SIZE} height={DONUT_SIZE}>
      <G rotation={-90} origin={`${DONUT_CX},${DONUT_CY}`}>
        {segments.map((seg, i) => {
          const arc = (seg.value / total) * DONUT_C;
          const offset = DONUT_C - cumLen;
          cumLen += arc;
          return (
            <Circle
              key={i}
              cx={DONUT_CX} cy={DONUT_CY} r={DONUT_R}
              fill="none"
              stroke={seg.color}
              strokeWidth={DONUT_STROKE}
              strokeDasharray={`${arc} ${DONUT_C - arc}`}
              strokeDashoffset={offset}
              strokeLinecap="butt"
            />
          );
        })}
      </G>
    </Svg>
  );
}

export default function DoctorHomeScreen({ navigation }) {
  const [profile, setProfile] = useState(null);
  const [allAppts, setAllAppts] = useState([]);
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [stats, setStats] = useState({ patients: 0, todayAppts: 0, pending: 0, completed: 0, revenue: 0, weekAppts: 0 });
  const [todaySchedule, setTodaySchedule] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [recentPatients, setRecentPatients] = useState([]);
  const [trendData, setTrendData] = useState(null);
  const [sessionBreakdown, setSessionBreakdown] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // E-Pharmacy modal
  const [showEPharmacyModal, setShowEPharmacyModal] = useState(false);
  const [selectedPatientIds, setSelectedPatientIds] = useState(new Set());
  const [pharmacyForm, setPharmacyForm] = useState({ name: '', address: '', phone: '' });
  const [savingPharmacy, setSavingPharmacy] = useState(false);
  const [ephSearch, setEphSearch] = useState('');
  const [ephSource, setEphSource] = useState('platform'); // 'platform' | 'manual'
  const [ephPharmacies, setEphPharmacies] = useState([]);
  const [ephBranches, setEphBranches] = useState([]);
  const [ephPharmacyId, setEphPharmacyId] = useState('');
  const [ephPharmacyName, setEphPharmacyName] = useState('');
  const [ephBranchId, setEphBranchId] = useState('');
  const [ephBranchName, setEphBranchName] = useState('');
  const [ephLoadingPh, setEphLoadingPh] = useState(false);
  const [ephLoadingBranches, setEphLoadingBranches] = useState(false);
  const [showEphPhPicker, setShowEphPhPicker] = useState(false);
  const [showEphBrPicker, setShowEphBrPicker] = useState(false);

  // Calendar
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());

  useEffect(() => { loadData(); }, []);
  useReloadOnReturn(() => loadData());

  useEffect(() => {
    if (!showEPharmacyModal) return;
    let cancelled = false;
    (async () => {
      setEphLoadingPh(true);
      try {
        const snap = await api('/api/v1/pharmacies?status=active');
        if (!cancelled) setEphPharmacies(snap || []);
      } catch {
        if (!cancelled) setEphPharmacies([]);
      } finally {
        if (!cancelled) setEphLoadingPh(false);
      }
    })();
    return () => { cancelled = true; };
  }, [showEPharmacyModal]);

  const loadEphBranches = async (pharmacyId) => {
    if (!pharmacyId) {
      setEphBranches([]);
      return;
    }
    setEphLoadingBranches(true);
    setEphBranches([]);
    try {
      const snap = await api(`/api/v1/pharmacy-branches?pharmacyId=${pharmacyId}&status=active`);
      setEphBranches(snap || []);
    } catch {
      setEphBranches([]);
    } finally {
      setEphLoadingBranches(false);
    }
  };

  // Reload profile photo immediately when updated from Settings
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('refreshProfile', async () => {
      const uid = await getStoredUserId();
      if (!uid) return;
      try {
        const dData = await api(`/api/v1/doctors/${uid}`);
        if (dData) {
          setProfile(prev => ({ ...(prev || {}), ...dData, id: uid, photoURL: dData.photoURL || null }));
        }
      } catch (_) {}
    });
    return () => sub.remove();
  }, []);

  const loadData = async () => {
    try {
      const uid = await getStoredUserId();
      if (!uid) return;

      const dData = await api(`/api/v1/doctors/${uid}`).catch(() => null);
      if (dData) {
        setProfile({ id: uid, ...dData, photoURL: dData.photoURL || null });
      }

      const rawAppts = await api(`/api/v1/medical/appointments/doctor/${uid}`).catch(() => []) || [];

      // Build name map for enrichment
      const tempPatMap = new Map();
      rawAppts.forEach(a => { if (a.clientId) tempPatMap.set(a.clientId, { id: a.clientId, name: a.clientName || '' }); });
      const tempEnriched = await enrichPatientNames(tempPatMap);
      const tempNameMap = {};
      for (const [id, p] of tempEnriched.entries()) tempNameMap[id] = p.name;

      const appts = rawAppts.map(a => ({
        ...a,
        clientName: (a.clientId && tempNameMap[a.clientId]) ? tempNameMap[a.clientId] : (a.clientName || 'Patient'),
      }));

      const todayAppts = appts.filter(a => a.date === TODAY).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const pending = appts.filter(a => a.status === 'pending');
      const completed = appts.filter(a => a.status === 'completed');

      const weekEnd = new Date();
      weekEnd.setDate(weekEnd.getDate() + 7);
      const weekEndStr = weekEnd.toISOString().split('T')[0];
      const weekAppts = appts.filter(a => a.date >= TODAY && a.date <= weekEndStr && a.status !== 'cancelled');

      // Same figure as Earnings and Analytics: paid bookings, less commission and refunds.
      const money = await api('/api/v1/finance/earnings/summary').catch(() => null);
      const revenue = Number(money?.lifetimeNet || 0);

      const patMap = new Map();
      appts.forEach(a => {
        if (!a.clientId) return;
        const prev = patMap.get(a.clientId);
        if (!prev || visitDate(a) > (prev.lastDate || '')) {
          patMap.set(a.clientId, { id: a.clientId, name: a.clientName || 'Patient', lastDate: visitDate(a) });
        }
      });

      const activity = [...appts]
        .filter(a => a.createdAt)
        .sort((a, b) => (toDateSafe(b.createdAt) || 0) - (toDateSafe(a.createdAt) || 0) || visitDate(b).localeCompare(visitDate(a)))
        .slice(0, 6);

      setStats({
        patients: patMap.size,
        todayAppts: todayAppts.length,
        pending: pending.length,
        completed: completed.length,
        revenue,
        weekAppts: weekAppts.length,
      });
      // ── Trend data (last 6 months) ──
      const now = new Date();
      const trendLabels = [];
      const trendAppts = [];
      const trendPats = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        trendLabels.push(d.toLocaleDateString('en-US', { month: 'short' }));
        const monthAppts = appts.filter(a => (a.date || '').startsWith(prefix));
        trendAppts.push(monthAppts.length);
        trendPats.push(new Set(monthAppts.map(a => a.clientId).filter(Boolean)).size);
      }
      setTrendData({
        labels: trendLabels,
        datasets: [
          { data: trendAppts, color: (o = 1) => `rgba(59,130,246,${o})`, strokeWidth: 2 },
          { data: trendPats,  color: (o = 1) => `rgba(139,92,246,${o})`, strokeWidth: 2 },
        ],
      });

      // ── Session breakdown ──
      setSessionBreakdown([
        { label: 'Completed', value: completed.length,                       color: '#3b82f6' },
        { label: 'Confirmed', value: appts.filter(a => a.status === 'confirmed').length, color: '#22c55e' },
        { label: 'Pending',   value: pending.length,                         color: '#f59e0b' },
      ]);

      setAllAppts(appts);
      setTodaySchedule(todayAppts);
      setRecentActivity(activity);
      setRecentPatients(Array.from(patMap.values()).sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || '')).slice(0, 5));
    } catch (err) {
      console.error('DoctorHome load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // ── E-Pharmacy helpers ──────────────────────────────────────────────────────
  const allPatients = useMemo(() => {
    const patMap = new Map();
    allAppts.forEach(a => {
      if (!a.clientId) return;
      if (!patMap.has(a.clientId)) {
        patMap.set(a.clientId, { id: a.clientId, name: a.clientName || 'Patient' });
      }
    });
    return Array.from(patMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allAppts]);

  const ephPatients = useMemo(() => {
    if (!ephSearch.trim()) return allPatients;
    const q = ephSearch.toLowerCase();
    return allPatients.filter(p => p.name.toLowerCase().includes(q));
  }, [allPatients, ephSearch]);

  const togglePatient = (id) => {
    setSelectedPatientIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openEPharmacy = () => {
    setSelectedPatientIds(new Set());
    setPharmacyForm({ name: '', address: '', phone: '' });
    setEphSearch('');
    setEphSource('platform');
    setEphPharmacyId('');
    setEphPharmacyName('');
    setEphBranchId('');
    setEphBranchName('');
    setEphBranches([]);
    setShowEphPhPicker(false);
    setShowEphBrPicker(false);
    setShowEPharmacyModal(true);
  };

  const pickEphPharmacy = (ph) => {
    setEphPharmacyId(ph.id);
    setEphPharmacyName(ph.pharmacyName || ph.name || 'Pharmacy');
    setEphBranchId('');
    setEphBranchName('');
    setShowEphPhPicker(false);
    loadEphBranches(ph.id);
  };

  const pickEphBranch = (br) => {
    setEphBranchId(br.id);
    setEphBranchName(br.branchName || 'Branch');
    setShowEphBrPicker(false);
  };

  // A typed pharmacy turned out to be on NessaHub: select it in the directory instead.
  const pickMatchedPharmacy = ({ ph, br, branches }) => {
    setEphSource('platform');
    setEphPharmacyId(ph.id);
    setEphPharmacyName(ph.pharmacyName || ph.name || '');
    setEphBranches(branches);
    setEphBranchId(br.id);
    setEphBranchName(br.branchName || '');
  };

  const saveEPharmacy = async () => {
    if (selectedPatientIds.size === 0) {
      alert('Please select at least one patient.');
      return;
    }

    let pharmacy;
    if (ephSource === 'platform') {
      if (!ephPharmacyId || !ephBranchId) {
        alert('Select a pharmacy and branch from the platform directory.');
        return;
      }
      const ph = ephPharmacies.find(p => p.id === ephPharmacyId);
      const br = ephBranches.find(b => b.id === ephBranchId);
      const lineName = [ephBranchName, ephPharmacyName].filter(Boolean).join(' · ');
      pharmacy = {
        name: lineName,
        address: (br?.address || ph?.address || '').trim(),
        country: (br?.country || ph?.country || br?.location?.country || ph?.location?.country || '').trim(),
        city: (br?.city || ph?.city || br?.location?.city || ph?.location?.city || '').trim(),
        area: (br?.area || ph?.area || br?.location?.area || ph?.location?.area || '').trim(),
        region: (br?.region || ph?.region || br?.location?.region || ph?.location?.region || '').trim(),
        street: (br?.street || ph?.street || br?.location?.street || ph?.location?.street || '').trim(),
        ghanaDigitalAddress: (br?.ghanaDigitalAddress || ph?.ghanaDigitalAddress || '').trim(),
        latitude: coordinate(br?.latitude ?? ph?.latitude ?? br?.location?.latitude ?? ph?.location?.latitude),
        longitude: coordinate(br?.longitude ?? ph?.longitude ?? br?.location?.longitude ?? ph?.location?.longitude),
        phone: (br?.phone || br?.contactNumber || ph?.phone || ph?.contactNumber || '').trim(),
        pharmacyId: ephPharmacyId,
        branchId: ephBranchId,
        pharmacyName: ephPharmacyName,
        branchName: ephBranchName,
        source: 'platform',
        addedByDoctor: true,
        addedAt: new Date().toISOString(),
      };
    } else {
      if (!pharmacyForm.name.trim()) {
        alert('Please enter a pharmacy name.');
        return;
      }
      pharmacy = {
        name: pharmacyForm.name.trim(),
        address: pharmacyForm.address.trim(),
        country: '',
        city: '',
        area: '',
        region: '',
        street: '',
        ghanaDigitalAddress: '',
        latitude: null,
        longitude: null,
        phone: pharmacyForm.phone.trim(),
        source: 'manual',
        addedByDoctor: true,
        addedAt: new Date().toISOString(),
      };
    }

    setSavingPharmacy(true);
    try {
      let added = 0;
      let skippedDup = 0;
      for (const patientId of selectedPatientIds) {
        const patData = await api(`/api/v1/patients/${patientId}`).catch(() => null);
        const cleaned = dedupePatientPharmacies(patData?.pharmacies || []);
        if (hasPatientPharmacy(cleaned, pharmacy)) {
          skippedDup += 1;
          continue;
        }
        await api(`/api/v1/patients/${patientId}`, { method: 'PATCH', body: { pharmacies: [...cleaned, pharmacy] } });
        added += 1;
      }
      setShowEPharmacyModal(false);
      const parts = [];
      if (added) parts.push(`Added to ${added} patient${added > 1 ? 's' : ''}.`);
      if (skippedDup) parts.push(`${skippedDup} skipped (already on file).`);
      alert(parts.join(' ') || 'No changes.');
    } catch (err) {
      console.error('E-Pharmacy save error:', err);
      alert('Failed to save. Please try again.');
    } finally {
      setSavingPharmacy(false);
    }
  };
  // ────────────────────────────────────────────────────────────────────────────

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning 👨‍⚕️';
    if (h < 17) return 'Good Afternoon 👨‍⚕️';
    return 'Good Evening 👨‍⚕️';
  };

  // Build calendar grid
  const apptsByDate = {};
  allAppts.forEach(a => {
    if (!a.date) return;
    if (!apptsByDate[a.date]) apptsByDate[a.date] = [];
    apptsByDate[a.date].push(a);
  });

  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const prevMonth = () => { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); } else setCalMonth(m => m - 1); };
  const nextMonth = () => { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); } else setCalMonth(m => m + 1); };

  const activityMessage = (appt) => {
    if (appt.status === 'pending') return `${appt.clientName || 'Patient'} booked an appointment`;
    if (appt.status === 'confirmed') return `Appointment confirmed with ${appt.clientName || 'Patient'}`;
    if (appt.status === 'completed') return `Session completed with ${appt.clientName || 'Patient'}`;
    return `Appointment cancelled — ${appt.clientName || 'Patient'}`;
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={DoctorColors.primary} /></View>;
  }

  return (
    <>
    <ScrollView showsVerticalScrollIndicator={false}
      // The keyboard covered whatever was being typed into: this screen had
      // no keyboard handling at all. iOS insets the scroll view; Android
      // resizes the window (app.json softwareKeyboardLayoutMode default).
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={styles.container}
      contentContainerStyle={{ paddingTop: 14, paddingBottom: 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} tintColor={DoctorColors.primary} />}
    >
      <HomeHero color={DoctorColors.primaryDark} clear="rgba(21,90,156,0)" source={require('../../../assets/clinician-hero.jpg')} artWidth={150} style={styles.hero}>
        {/* Name and today's work only: the drawer carries the profile. */}
        <Text style={styles.greeting}>{greeting()}</Text>
        <Text style={styles.doctorName} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>Dr. {profile?.name || 'Doctor'}</Text>
        <Text style={styles.specialty} numberOfLines={1}>{profile?.specialty || profile?.specialization || 'General Practice'}</Text>
        <HeroDate />
        <View style={styles.headerBadgesRow}>
          <View style={styles.badge}>
            <Ionicons name="today-outline" size={13} color={DoctorColors.primary} />
            <Text style={styles.badgeText}>{stats.todayAppts} today</Text>
          </View>
          {stats.pending > 0 && (
            <View style={[styles.badge, { backgroundColor: '#fff7ed' }]}>
              <Ionicons name="time-outline" size={13} color="#c2410c" />
              <Text style={[styles.badgeText, { color: '#c2410c' }]}>{stats.pending} pending</Text>
            </View>
          )}
        </View>
      </HomeHero>

      <StatCards
        style={styles.stats}
        items={[
          { label: 'Patients', value: stats.patients, icon: 'account-group', color: '#1e40af', go: () => navigation.navigate('DoctorPatients') },
          { label: 'Today', value: stats.todayAppts, icon: 'calendar-today', color: '#166534', go: () => navigation.navigate('DoctorAppointments') },
          { label: 'Pending', value: stats.pending, icon: 'clock-outline', color: '#92400e', go: () => navigation.navigate('DoctorAppointments') },
          { label: 'Completed', value: stats.completed, icon: 'check-circle-outline', color: '#4c1d95', go: () => navigation.navigate('DoctorAppointments') },
          { label: 'Earned', value: `₵${stats.revenue.toLocaleString()}`, icon: 'finance', color: '#0f766e', go: () => navigation.navigate('DoctorEarnings') },
          { label: 'This Week', value: stats.weekAppts, icon: 'calendar-week', color: '#075985', go: () => navigation.navigate('DoctorAppointments') },
        ].map((x) => ({ ...x, tinted: true }))}
      />

      <View style={[glassCard, styles.quick]}>
        <GlassSheen color={DoctorColors.primary} />
        <HomeHeading title="Quick Actions" action="See All" onAction={() => navigation.openDrawer?.()} />
        <Shortcuts
          items={[
            { label: 'Patients', icon: 'account-group', tone: 'blue', screen: 'DoctorPatients' },
            { label: 'Appointments', icon: 'calendar-month', tone: 'green', badge: stats.pending, screen: 'DoctorAppointments' },
            { label: 'Video Calls', icon: 'video', tone: 'violet', screen: 'DoctorVideo' },
            { label: 'Prescriptions', icon: 'pill', tone: 'amber', screen: 'DoctorPrescriptions' },
            { label: 'Messages', icon: 'message-text', tone: 'teal', screen: 'DoctorMessages' },
            { label: 'Notes', icon: 'note-edit', tone: 'rose', screen: 'DoctorNotes' },
            { label: 'Lab & Scans', icon: 'flask', tone: 'violet', screen: 'DoctorDiagnosticResults' },
            { label: 'E-Pharmacy', icon: 'storefront', tone: 'teal', go: openEPharmacy },
          ].map((x) => ({ ...x, go: x.go || (() => navigation.navigate(x.screen)) }))}
        />
      </View>

      {/* Today's Schedule */}
      <View style={styles.section}>
        <HomeHeading title="Today's Schedule" action="See All" onAction={() => navigation.navigate('DoctorAppointments')} />
        {todaySchedule.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="Calendar" tone="sky" size={26} /></View>
            <Text style={styles.emptyText}>No appointments today</Text>
          </View>
        ) : (
          todaySchedule.map(appt => {
            const sc = STATUS_COLORS[appt.status] || STATUS_COLORS.pending;
            return (
              <View key={appt.id} style={styles.scheduleCard}>
                <View style={[styles.timeBox, { backgroundColor: DoctorColors.primaryLight }]}>
                  <Text style={styles.timeBoxText}>{(appt.time || '--:--').slice(0, 5)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.schedPatient}>{appt.clientName || 'Patient'}</Text>
                  <Text style={styles.schedMeta}>{appt.consultationType || 'Consultation'}</Text>
                </View>
                <View style={[styles.badge, { backgroundColor: sc.bg }]}>
                  <Text style={[styles.badgeText, { color: sc.text }]}>{appt.status}</Text>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Mini Calendar */}
      <HomePanel
        icon="calendar-month" color={DoctorColors.primary} title="My Calendar" sub="Tap a free day to schedule a patient"
        art={<CalendarArt width={84} blue />} open={calendarOpen} onToggle={() => setCalendarOpen((v) => !v)} style={styles.calPanel}
      >
        <View style={styles.calHeader}>
          <TouchableOpacity onPress={prevMonth} style={styles.calNav}>
            <Ionicons name="chevron-back" size={18} color={DoctorColors.text} />
          </TouchableOpacity>
          <Text style={styles.calTitle}>{MONTHS[calMonth]} {calYear}</Text>
          <TouchableOpacity onPress={nextMonth} style={styles.calNav}>
            <Ionicons name="chevron-forward" size={18} color={DoctorColors.text} />
          </TouchableOpacity>
        </View>

        {/* Day headers */}
        <View style={styles.calDayRow}>
          {DAYS_SHORT.map(d => <Text key={d} style={styles.calDayHeader}>{d}</Text>)}
        </View>

        {/* Grid */}
        <View style={styles.calGrid}>
          {cells.map((day, idx) => {
            if (!day) return <View key={idx} style={styles.calCell} />;
            const dateStr = toDateStr(calYear, calMonth, day);
            const dayAppts = apptsByDate[dateStr] || [];
            const isToday = dateStr === TODAY;
            const hasPending = dayAppts.some(a => a.status === 'pending');
            const hasConfirmed = dayAppts.some(a => a.status === 'confirmed');

            let cellBg = 'transparent';
            let cellBorder = 'transparent';
            if (isToday) { cellBg = '#eff6ff'; cellBorder = '#2563eb'; }
            else if (hasConfirmed) { cellBg = '#f0fdf4'; cellBorder = '#86efac'; }
            else if (hasPending) { cellBg = '#fffbeb'; cellBorder = '#fde68a'; }
            else if (dayAppts.length > 0) { cellBg = '#f8fafc'; cellBorder = '#e2e8f0'; }

            return (
              <TouchableOpacity
                key={idx}
                style={[styles.calCell, { backgroundColor: cellBg, borderColor: cellBorder, borderWidth: cellBorder !== 'transparent' ? 1 : 0 }]}
                onPress={() => {
                  // A day with appointments opens them; an empty day from today on opens the
                  // schedule form on that date — as on the therapist home.
                  if (dayAppts.length > 0) { navigation.navigate('DoctorAppointments'); return; }
                  if (dateStr < localToday()) { Alert.alert('Invalid date', 'You cannot schedule appointments in the past.'); return; }
                  navigation.navigate('DoctorAppointments', { scheduleDate: dateStr });
                }}
                activeOpacity={0.7}
              >
                <Text style={[styles.calDayNum, isToday && styles.calDayNumToday]}>{day}</Text>
                {dayAppts.slice(0, 1).map((a, i) => {
                  const sc = STATUS_COLORS[a.status] || STATUS_COLORS.pending;
                  return (
                    <View key={i} style={[styles.calApptPill, { backgroundColor: sc.dot + '22' }]}>
                      <Text style={[styles.calApptText, { color: sc.dot }]} numberOfLines={1}>
                        {(a.time || '').slice(0, 5)} {(a.clientName || '').slice(0, 5)}
                      </Text>
                    </View>
                  );
                })}
                {dayAppts.length > 1 && (
                  <Text style={styles.calMore}>+{dayAppts.length - 1}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </HomePanel>

      <View style={styles.cardInset}>
      {/* Counted server-side; the model only writes the sentence over those
          figures, so the card is right even when the model is not there. */}
      <DailyBriefCard
        navigation={navigation}
        accent={DoctorColors.primary}
        routeFor={(key) => ({
          appointments: 'DoctorAppointments',
          unread_messages: 'DoctorMessages',
          followups_to_review: 'DoctorCheckIns',
          new_results: 'DoctorDiagnosticResults',
        }[key])}
      />
      </View>

      {/* Transcribed sessions whose notes are not saved yet. */}
      <View style={{ paddingHorizontal: 16 }}><SessionsToReviewMobile accent={DoctorColors.primary} /></View>

      <View style={styles.cardInset}>
      {/* The companion to the brief's unread count: which of them need you
          first. Sorted on request, because it costs a model call per message. */}
      <InboxTriageCard
        accent={DoctorColors.primary}
        onOpen={() => navigation.navigate('DoctorMessages')}
      />
      </View>

      {/* Recent Patients */}
      <View style={styles.section}>
        <HomeHeading title="Recent Patients" action="See All" onAction={() => navigation.navigate('DoctorPatients')} />
        {recentPatients.map(p => (
          <TouchableOpacity
            key={p.id}
            style={styles.patientRow}
            onPress={() => navigation.getParent()?.navigate('DoctorPatientDetail', { patientId: p.id, patientName: p.name, patientEmail: p.email })}
          >
            <View style={styles.patientAvatar}>
              <Text style={styles.patientAvatarText}>{(p.name || 'P')[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.patientName}>{p.name}</Text>
              <Text style={styles.patientMeta}>Last visit: {p.lastDate || '—'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.locationCardSlot}>
        <LocationSummaryCardMobile profile={profile} onEdit={() => navigation.navigate('DoctorSettings')} />
        {/* Weather at the doctor's saved location — every role's home has it now. */}
        <View style={{ marginTop: 10, marginHorizontal: 16 }}><WeatherCardMobile profile={profile} embedded /></View>
      </View>

      {/* Recent Activity */}
      <View style={styles.section}>
        <HomeHeading title="Recent Activity" />
        {recentActivity.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Activity will appear as appointments are booked.</Text>
          </View>
        ) : (
          recentActivity.map(appt => {
            const sc = STATUS_COLORS[appt.status] || STATUS_COLORS.pending;
            return (
              <View key={appt.id} style={[styles.activityRow, { borderLeftColor: sc.dot }]}>
                <View style={[styles.activityIcon, { backgroundColor: sc.dot + '22' }]}>
                  <Ionicons name={sc.icon} size={18} color={sc.dot} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.activityMsg}>{activityMessage(appt)}</Text>
                  <Text style={styles.activityTime}>{appt.date} {appt.time ? `· ${appt.time}` : ''}</Text>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Charts Row */}
      {trendData && (
        <View style={styles.section}>
          {/* Line Chart */}
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Appointment Trends (6 months)</Text>
            <LineChart
              data={trendData}
              segments={Math.min(4, Math.max(1, ...trendData.datasets.flatMap(d => d.data)))}
              width={SCREEN_W - 64}
              height={160}
              chartConfig={{
                backgroundColor: '#fff',
                backgroundGradientFrom: '#fff',
                backgroundGradientTo: '#fff',
                decimalPlaces: 0,
                color: (o = 1) => `rgba(15,61,56,${o})`,
                labelColor: (o = 1) => `rgba(100,116,139,${o})`,
                style: { borderRadius: 8 },
                propsForDots: { r: '4', strokeWidth: '2' },
                propsForBackgroundLines: { stroke: '#f1f5f9' },
              }}
              bezier
              style={{ borderRadius: 8, marginLeft: -12 }}
              withInnerLines
              withOuterLines={false}
              fromZero
            />
            {/* Legend */}
            <View style={styles.chartLegend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#3b82f6' }]} />
                <Text style={styles.legendText}>Appointments</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#8b5cf6' }]} />
                <Text style={styles.legendText}>Unique Patients</Text>
              </View>
            </View>
          </View>

          {/* Donut + Breakdown */}
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Session Breakdown</Text>
            <View style={styles.donutRow}>
              <View style={{ alignItems: 'center' }}>
                <DonutChart segments={sessionBreakdown} />
                <Text style={styles.donutTotal}>
                  {sessionBreakdown.reduce((s, d) => s + d.value, 0)} Total
                </Text>
              </View>
              <View style={styles.donutLegend}>
                {sessionBreakdown.map((s, i) => (
                  <View key={i} style={styles.donutLegendItem}>
                    <View style={[styles.donutLegendDot, { backgroundColor: s.color }]} />
                    <Text style={styles.donutLegendLabel}>{s.label}</Text>
                    <Text style={styles.donutLegendValue}>{s.value}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Shared FAQ (backend /api/v1/faq) — same answers as the website. */}
      <FaqSection compact audience="clinician" />
    </ScrollView>

    {/* ── E-Pharmacy Modal ── */}
    <Modal
      visible={showEPharmacyModal}
      transparent
      animationType="slide"
      onRequestClose={() => setShowEPharmacyModal(false)}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={eph.overlay}>
        <View style={eph.card}>
          {/* Header */}
          <View style={eph.header}>
            <View style={eph.headerIconWrap}>
              <Ionicons name="storefront-outline" size={22} color="#0f766e" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={eph.title}>Add E-Pharmacy</Text>
              <Text style={eph.subtitle}>Assign a pharmacy to your patients</Text>
            </View>
            <TouchableOpacity style={eph.closeBtn} onPress={() => setShowEPharmacyModal(false)}>
              <Ionicons name="close" size={20} color="#64748b" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

            {/* Source toggle */}
            <View style={eph.modeRow}>
              <TouchableOpacity
                style={[eph.modeChip, ephSource === 'platform' && eph.modeChipOn]}
                onPress={() => setEphSource('platform')}
              >
                <Text style={[eph.modeChipText, ephSource === 'platform' && eph.modeChipTextOn]}>Platform directory</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[eph.modeChip, ephSource === 'manual' && eph.modeChipOn]}
                onPress={() => setEphSource('manual')}
              >
                <Text style={[eph.modeChipText, ephSource === 'manual' && eph.modeChipTextOn]}>Enter manually</Text>
              </TouchableOpacity>
            </View>

            {/* Pharmacy details */}
            <View style={eph.sectionBlock}>
              <Text style={eph.sectionLabel}>
                {ephSource === 'platform' ? 'Choose e-pharmacy (onboarded)' : 'Pharmacy details'}
              </Text>

              {ephSource === 'platform' ? (
                <>
                  <Text style={eph.helper}>Only pharmacies approved by admin appear here (same list as when routing prescriptions).</Text>
                  {ephLoadingPh ? (
                    <ActivityIndicator color={DoctorColors.primary} style={{ marginVertical: 12 }} />
                  ) : ephPharmacies.length === 0 ? (
                    <Text style={eph.warn}>No active pharmacies in the directory. Use &quot;Enter manually&quot; or ask admin to approve the pharmacy.</Text>
                  ) : (
                    <>
                      <Text style={eph.fieldLbl}>Pharmacy *</Text>
                      <TouchableOpacity style={eph.pickerBtn} onPress={() => { setShowEphBrPicker(false); setShowEphPhPicker(v => !v); }}>
                        <Text style={eph.pickerBtnText} numberOfLines={1}>
                          {ephPharmacyId ? ephPharmacyName : '— Select pharmacy —'}
                        </Text>
                        <Ionicons name={showEphPhPicker ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
                      </TouchableOpacity>
                      {showEphPhPicker && (
                        <View style={eph.pickerList}>
                          {ephPharmacies.map(ph => (
                            <TouchableOpacity key={ph.id} style={eph.pickerItem} onPress={() => pickEphPharmacy(ph)}>
                              <Text style={eph.pickerItemText}>{ph.pharmacyName || ph.name || 'Pharmacy'}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}

                      <Text style={[eph.fieldLbl, { marginTop: 12 }]}>Branch *</Text>
                      <TouchableOpacity
                        style={[eph.pickerBtn, !ephPharmacyId && { opacity: 0.55 }]}
                        disabled={!ephPharmacyId}
                        onPress={() => { if (!ephPharmacyId) return; setShowEphPhPicker(false); setShowEphBrPicker(v => !v); }}
                      >
                        <Text style={eph.pickerBtnText} numberOfLines={1}>
                          {!ephPharmacyId
                            ? 'Select pharmacy first'
                            : ephLoadingBranches
                              ? 'Loading branches…'
                              : ephBranchId
                                ? ephBranchName
                                : ephBranches.length === 0
                                  ? 'No active branches'
                                  : '— Select branch —'}
                        </Text>
                        <Ionicons name={showEphBrPicker ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
                      </TouchableOpacity>
                      {showEphBrPicker && ephBranches.length > 0 && (
                        <View style={eph.pickerList}>
                          {ephBranches.map(br => (
                            <TouchableOpacity key={br.id} style={eph.pickerItem} onPress={() => pickEphBranch(br)}>
                              <Text style={eph.pickerItemText}>{br.branchName || 'Branch'}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <TextInput
                    style={eph.input}
                    placeholder="Pharmacy name *"
                    placeholderTextColor="#94a3b8"
                    value={pharmacyForm.name}
                    onChangeText={v => setPharmacyForm(p => ({ ...p, name: v }))}
                  />
                  <TextInput
                    style={[eph.input, { marginTop: 8 }]}
                    placeholder="Address (optional)"
                    placeholderTextColor="#94a3b8"
                    value={pharmacyForm.address}
                    onChangeText={v => setPharmacyForm(p => ({ ...p, address: v }))}
                  />
                  <TextInput
                    style={[eph.input, { marginTop: 8 }]}
                    placeholder="Phone number (optional)"
                    placeholderTextColor="#94a3b8"
                    keyboardType="phone-pad"
                    value={pharmacyForm.phone}
                    onChangeText={v => setPharmacyForm(p => ({ ...p, phone: v }))}
                  />
                  <PharmacyMatch name={pharmacyForm.name} phone={pharmacyForm.phone} onUse={pickMatchedPharmacy} />
                </>
              )}
            </View>

            {/* Patient selection */}
            <View style={eph.sectionBlock}>
              <View style={eph.patientSectionHeader}>
                <Text style={eph.sectionLabel}>Select Patients</Text>
                {selectedPatientIds.size > 0 && (
                  <View style={eph.selectionBadge}>
                    <Text style={eph.selectionBadgeText}>{selectedPatientIds.size} selected</Text>
                  </View>
                )}
              </View>

              {/* Search */}
              <View style={eph.searchBar}>
                <Ionicons name="search-outline" size={15} color="#94a3b8" />
                <TextInput
                  style={eph.searchInput}
                  placeholder="Search patients…"
                  placeholderTextColor="#94a3b8"
                  value={ephSearch}
                  onChangeText={setEphSearch}
                />
              </View>

              {allPatients.length === 0 ? (
                <View style={eph.emptyPatients}>
                  <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="People" tone="teal" size={26} /></View>
                  <Text style={eph.emptyPatientsText}>No patients found</Text>
                </View>
              ) : (
                ephPatients.map(p => {
                  const isSelected = selectedPatientIds.has(p.id);
                  return (
                    <TouchableOpacity
                      key={p.id}
                      style={[eph.patientRow, isSelected && eph.patientRowSelected]}
                      onPress={() => togglePatient(p.id)}
                      activeOpacity={0.7}
                    >
                      <View style={[eph.patientAvatar, isSelected && eph.patientAvatarSelected]}>
                        <Text style={[eph.patientAvatarText, isSelected && { color: '#fff' }]}>
                          {(p.name || 'P')[0].toUpperCase()}
                        </Text>
                      </View>
                      <Text style={[eph.patientName, isSelected && eph.patientNameSelected]}>{p.name}</Text>
                      <View style={[eph.checkbox, isSelected && eph.checkboxSelected]}>
                        {isSelected && <Ionicons name="checkmark" size={14} color="#fff" />}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>

            {/* Save button */}
            <TouchableOpacity
              style={[eph.saveBtn, (savingPharmacy || selectedPatientIds.size === 0 || (ephSource === 'platform' && (!ephPharmacyId || !ephBranchId)) || (ephSource === 'manual' && !pharmacyForm.name.trim())) && { opacity: 0.6 }]}
              onPress={saveEPharmacy}
              disabled={
                savingPharmacy
                || selectedPatientIds.size === 0
                || (ephSource === 'platform' && (!ephPharmacyId || !ephBranchId))
                || (ephSource === 'manual' && !pharmacyForm.name.trim())
              }
              activeOpacity={0.8}
            >
              {savingPharmacy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="storefront-outline" size={18} color="#fff" />
                  <Text style={eph.saveBtnText}>
                    {selectedPatientIds.size === 0
                      ? 'Select patients first'
                      : ephSource === 'manual' && !pharmacyForm.name.trim()
                        ? 'Enter pharmacy name'
                        : ephSource === 'platform' && (!ephPharmacyId || !ephBranchId)
                          ? 'Select pharmacy & branch'
                          : `Add to ${selectedPatientIds.size} Patient${selectedPatientIds.size > 1 ? 's' : ''}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <View style={{ height: 24 }} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
      <AiAssistantFab clinician />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: DoctorColors.background },
  hero: { marginHorizontal: 16 },
  stats: { marginHorizontal: 16, marginTop: 12, marginBottom: 14 },
  quick: { marginHorizontal: 16, marginBottom: 16, paddingBottom: 18 },
  calPanel: { marginHorizontal: 16, marginBottom: 14 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  greeting: { fontSize: 13, color: 'rgba(255,255,255,0.85)', marginBottom: 2 },
  doctorName: { fontSize: 22, fontWeight: '800', color: '#fff', marginBottom: 2 },
  specialty: { fontSize: 12.5, color: 'rgba(255,255,255,0.85)' },
  // Cards that carry a small margin of their own line up with the 16 px page edge.
  cardInset: { marginHorizontal: 12 },
  locationCardSlot: {
    marginTop: 12,
    marginBottom: 16,
  },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: DoctorColors.primaryLight,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20,
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: DoctorColors.primary },
  section: { paddingHorizontal: 16, marginBottom: 14 },
  // Calendar
  calHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  calNav: { padding: 6, borderRadius: 8, backgroundColor: '#f1f5f9' },
  calTitle: { fontSize: 14, fontWeight: '700', color: DoctorColors.text },
  calDayRow: { flexDirection: 'row', marginBottom: 4 },
  calDayHeader: { flex: 1, textAlign: 'center', fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calCell: {
    width: '14.28%', minHeight: 52, padding: 3, borderRadius: 6,
    alignItems: 'flex-start',
  },
  calDayNum: { fontSize: 12, fontWeight: '600', color: DoctorColors.text, marginBottom: 2, paddingLeft: 2 },
  calDayNumToday: {
    backgroundColor: '#2563eb', color: '#fff',
    width: 20, height: 20, borderRadius: 10, textAlign: 'center', lineHeight: 20, paddingLeft: 0,
  },
  calApptPill: { borderRadius: 4, paddingHorizontal: 3, paddingVertical: 1, marginBottom: 1, width: '100%' },
  calApptText: { fontSize: 8, fontWeight: '600' },
  calMore: { fontSize: 8, color: '#94a3b8', paddingLeft: 2 },
  // Schedule
  scheduleCard: {
    ...homeCard, padding: 12, marginBottom: 8,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  timeBox: {
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
  },
  timeBoxText: { fontSize: 13, fontWeight: '700', color: DoctorColors.primary },
  schedPatient: { fontSize: 14, fontWeight: '600', color: DoctorColors.text },
  schedMeta: { fontSize: 12, color: DoctorColors.textSecondary },
  // Activity
  activityRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#fff', borderRadius: 16, padding: 12, marginBottom: 7,
    borderLeftWidth: 3, borderLeftColor: '#e2e8f0',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  activityIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f1f5f9' },
  activityMsg: { fontSize: 13, fontWeight: '600', color: DoctorColors.text },
  activityTime: { fontSize: 11, color: DoctorColors.textSecondary, marginTop: 2 },
  // Patients
  patientRow: {
    ...homeCard, padding: 12, marginBottom: 8,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  patientAvatar: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: DoctorColors.primaryLight,
    justifyContent: 'center', alignItems: 'center',
  },
  patientAvatarText: { fontSize: 14, fontWeight: '700', color: DoctorColors.primary },
  patientName: { fontSize: 14, fontWeight: '600', color: DoctorColors.text },
  patientMeta: { fontSize: 11, color: DoctorColors.textSecondary },
  emptyCard: {
    ...homeCard, padding: 22, alignItems: 'center', gap: 8,
  },
  emptyText: { fontSize: 13, color: '#94a3b8', textAlign: 'center' },
  // Charts
  chartCard: {
    ...homeCard, padding: 16, marginBottom: 12,
  },
  chartTitle: { fontSize: 14, fontWeight: '700', color: DoctorColors.text, marginBottom: 12 },
  chartLegend: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12, color: '#64748b' },
  // Donut
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  donutTotal: { fontSize: 11, color: '#94a3b8', marginTop: 4 },
  donutLegend: { flex: 1, gap: 10 },
  donutLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  donutLegendDot: { width: 12, height: 12, borderRadius: 6 },
  donutLegendLabel: { flex: 1, fontSize: 13, color: DoctorColors.textSecondary },
  donutLegendValue: { fontSize: 16, fontWeight: '800', color: DoctorColors.text },
});

// ── E-Pharmacy modal styles ──────────────────────────────────────────────────
const eph = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.52)', justifyContent: 'flex-end' },
  card: {
    backgroundColor: '#fff', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 20, paddingTop: 16, maxHeight: '90%',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingBottom: 14, marginBottom: 4,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  headerIconWrap: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: '#ccfbf1', justifyContent: 'center', alignItems: 'center',
  },
  title: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  subtitle: { fontSize: 12, color: '#64748b', marginTop: 1 },
  closeBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center',
  },

  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  modeChip: {
    flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: '#e2e8f0',
    backgroundColor: '#fff', alignItems: 'center',
  },
  modeChipOn: { borderColor: '#0f766e', backgroundColor: '#f0fdfa' },
  modeChipText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  modeChipTextOn: { color: '#0f766e' },

  helper: { fontSize: 11, color: '#64748b', lineHeight: 16, marginBottom: 10 },
  warn: { fontSize: 12, color: '#b45309', lineHeight: 18 },
  fieldLbl: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 6 },
  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#bae6fd', borderRadius: 10,
    paddingHorizontal: 13, paddingVertical: 12,
  },
  pickerBtnText: { flex: 1, fontSize: 14, color: '#0f172a', marginRight: 8 },
  pickerList: {
    marginTop: 6, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, backgroundColor: '#fff',
    maxHeight: 180, overflow: 'hidden',
  },
  pickerItem: { paddingVertical: 12, paddingHorizontal: 13, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  pickerItemText: { fontSize: 14, color: '#334155', fontWeight: '600' },

  sectionBlock: {
    marginTop: 16, padding: 14, backgroundColor: '#f8fafc',
    borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0',
  },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  patientSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  selectionBadge: {
    backgroundColor: '#0f766e', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3,
  },
  selectionBadgeText: { fontSize: 11, color: '#fff', fontWeight: '700' },

  input: {
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#e2e8f0',
    borderRadius: 10, paddingHorizontal: 13, paddingVertical: 11,
    fontSize: 14, color: '#0f172a',
  },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#e2e8f0',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },

  patientRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10,
    marginBottom: 4, backgroundColor: '#fff',
    borderWidth: 1, borderColor: '#e2e8f0',
  },
  patientRowSelected: {
    backgroundColor: '#f0fdfa', borderColor: '#5eead4',
  },
  patientAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: DoctorColors.primaryLight,
    justifyContent: 'center', alignItems: 'center',
  },
  patientAvatarSelected: { backgroundColor: '#0f766e' },
  patientAvatarText: { fontSize: 14, fontWeight: '700', color: DoctorColors.primary },
  patientName: { flex: 1, fontSize: 14, fontWeight: '600', color: '#334155' },
  patientNameSelected: { color: '#0f766e' },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2,
    borderColor: '#cbd5e1', justifyContent: 'center', alignItems: 'center',
  },
  checkboxSelected: { backgroundColor: '#0f766e', borderColor: '#0f766e' },

  emptyPatients: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  emptyPatientsText: { fontSize: 13, color: '#94a3b8' },

  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0f766e', borderRadius: 14, padding: 15, marginTop: 16,
  },
  saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
