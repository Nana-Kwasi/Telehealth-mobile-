import { isStillToCome } from '../../utils/callState';
import useReloadOnReturn from '../../hooks/useReloadOnReturn';
import { IconBubbleMobile, EmptyLineMobile } from '../../components/EmptyStateMobile';
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
  Modal,
  Pressable,
  Image,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeroArt from '../../components/HeroArt';
import DailyBriefCard from '../../components/DailyBriefCard';
import InboxTriageCard from '../../components/InboxTriageCard';
import { SessionsToReviewMobile } from '../../components/SessionTranscriptsMobile';
import PracticeAnalyticsCard from '../../components/PracticeAnalyticsCard';
import ClinicianStatusBadge, { clinicianStatusOf } from '../../components/ClinicianStatusBadge';
import Svg, { Polyline } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../services/apiClient';
import { calculateClientProgress, progressLabel } from '../../utils/clientProgress';
import { buildProgressMetrics, overallProgressScore } from '../../utils/clientDashboardMetrics';
import { TherapistColors } from '../../constants/colors';
import { LineChart, BarChart } from 'react-native-chart-kit';
import LocationSummaryCardMobile from '../../components/LocationSummaryCardMobile';
import NessaHubHeartLogo from '../../components/NessaHubHeartLogo';
import NotificationBellButton from '../../components/NotificationBellButton';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import TherapistScheduleCallModal from '../../components/therapist/TherapistScheduleCallModal';
import ClientEPharmacyModal from './ClientEPharmacyModal';
import { loadTherapistCalendarClients } from '../../services/therapistCalendarService';
import { mergeLocationProfile, fetchAuthLocationProfile } from '../../utils/locationProfile';
import { ZC_GREEN as ZC } from '../../constants/therapyGreen';
import {
  enrichClientRecord,
  getClientDisplayName,
  toFirestoreDate, fetchPersonProfile } from '../../utils/clientTherapyMetrics';
import { resolveFileUrl } from '../../utils/mediaUrl';
import AiAssistantFab from '../../components/AiAssistantFab';

import FaqSection from '../../components/FaqSection';
const { width } = Dimensions.get('window');
const CHART_W = width - 64;

const KPI_NAV = {
  'Active Clients': 'TherapistClients',
  "Today's Sessions": 'TherapistSchedule',
  'Total Sessions': 'TherapistSchedule',
  'Total Notes': 'TherapistNotes',
  'Pending Notes': 'TherapistNotes',
  'Completion Rate': 'TherapistClients',
};

const calDayKey = (year, month, day) => `${year}-${month}-${day}`;

const startOfToday = () => {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
};

const chartConfig = {
  backgroundColor: 'rgba(255,255,255,0.72)',
  backgroundGradientFrom: '#fff',
  backgroundGradientTo: '#fff',
  decimalPlaces: 0,
  color: (opacity = 1) => `rgba(79,70,229,${opacity})`,
  labelColor: () => TherapistColors.textLight,
  style: { borderRadius: 12 },
  propsForDots: { r: '4', strokeWidth: '2', stroke: TherapistColors.primary },
};

function chartFromMonthly(rows) {
  if (!rows?.length) {
    return { labels: ['—'], datasets: [{ data: [0] }] };
  }
  return {
    labels: rows.map((d) => (d.day || '').slice(0, 8)),
    datasets: [{ data: rows.map((d) => d.sessions || 0) }],
  };
}

function barFromMonthly(rows) {
  if (!rows?.length) {
    return { labels: ['—'], datasets: [{ data: [0] }] };
  }
  return {
    labels: rows.map((d) => (d.day || '').slice(0, 8)),
    datasets: [{ data: rows.map((d) => d.sessions || 0) }],
  };
}

// The server names a session's start `scheduledTime`; the other two are older names.
const startOf = (c) => new Date(c?.scheduledTime || c?.scheduledAt || c?.startsAt || NaN);
const isCancelled = (c) => ['cancelled', 'canceled', 'declined', 'rejected'].includes(String(c?.status || '').toLowerCase());

const timeAgo = (date) => {
  // Guard the epoch. Callers used to do `new Date(x || 0)`, so a missing field
  // became 1 Jan 1970 and rendered as "20698d ago" instead of admitting it had
  // no date. An unusable date must say so, not print a number.
  if (!date || Number.isNaN(date.getTime()) || date.getTime() <= 0) return '';
  const diff = Date.now() - date.getTime();
  // A coming session is not "just now".
  if (diff < 0) return date.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

/**
 * A mood line for one client. Oldest to newest.
 *
 * Renders nothing below two points: one value is a dot pretending to be a
 * trend, and the empty slot keeps the row's alignment either way.
 */
function ProgressSpark({ points, color }) {
  const vals = (points || []).map(Number).filter(Number.isFinite);
  if (vals.length < 2) return <View style={styles.progSparkEmpty} />;
  const W = 68, H = 30, min = 0, max = 10;
  const step = W / (vals.length - 1);
  const d = vals
    .map((v, i) => `${i * step},${H - ((v - min) / (max - min)) * (H - 5) - 2.5}`)
    .join(' ');
  return (
    <Svg width={W} height={H} style={styles.progSpark}>
      <Polyline points={d} fill="none" stroke={color} strokeWidth="2.5"
                strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const TherapistHomeScreen = ({ navigation, profile }) => {
  const insets = useSafeAreaInsets();
  const [currentTime, setCurrentTime] = useState(new Date());
  // Must sit with the other hooks: there is an `if (isLoading) return` further
  // down, so declaring this below it made the hook count differ between
  // renders — "Rendered more hooks than during the previous render".
  const [photoFailed, setPhotoFailed] = useState(false);
  const [therapistProfile, setTherapistProfile] = useState(null);
  const [locationProfile, setLocationProfile] = useState(null);
  const [kpis, setKpis] = useState({
    activeClients: 0,
    todaySessions: 0,
    pendingNotes: 0,
    completionRate: 0,
    totalSessions: 0,
    totalNotes: 0,
  });
  const [todayAppointments, setTodayAppointments] = useState([]);
  const [upcomingAppointments, setUpcomingAppointments] = useState([]);
  const [weeklyData, setWeeklyData] = useState([]);
  const [clientProgress, setClientProgress] = useState([]);
  const [recentActivities, setRecentActivities] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [calDate, setCalDate] = useState(new Date());
  const [monthAppointmentKeys, setMonthAppointmentKeys] = useState(new Set());
  const [completingId, setCompletingId] = useState(null);
  const [activitiesExpanded, setActivitiesExpanded] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  // Psychiatry: the doctor home's E-Pharmacy action, for psychiatry clients.
  const [showEPharmacy, setShowEPharmacy] = useState(false);
  const [scheduleModalDate, setScheduleModalDate] = useState(null);
  const [scheduleClients, setScheduleClients] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [myId, setMyId] = React.useState('');

  const isAdminTherapist =
    profile?.role === 'admin' ||
    profile?.isAdminTherapist === true ||
    therapistProfile?.role === 'admin';

  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem('th.userId').then(uid => {
      if (uid) { setMyId(uid); loadDashboardData(uid); }
    });
  }, [profile?.role, profile?.isAdminTherapist]);

  useReloadOnReturn(() => loadDashboardData(null, true));

  const loadDashboardData = async (uid, quiet = false) => {
    const therapistId = uid || myId;
    if (!therapistId) return;
    if (!quiet) setIsLoading(true);
    const view = profile?.role === 'admin' || profile?.isAdminTherapist === true || therapistProfile?.role === 'admin';
    await Promise.allSettled([
      loadTherapistProfile(therapistId),
      loadKPIs(view, therapistId),
      loadTodaySchedule(view, therapistId),
      loadUpcomingAppointments(view, therapistId),
      loadClientProgress(view, therapistId),
      loadWeeklyData(view, therapistId),
      loadRecentActivities(view, therapistId),
      loadMonthAppointmentKeys(view, therapistId),
      loadScheduleClientsCache(therapistId),
    ]);
    setIsLoading(false);
    setRefreshing(false);
  };

  const loadScheduleClientsCache = async (therapistId) => {
    try {
      const list = await loadTherapistCalendarClients(therapistId, { lite: true });
      setScheduleClients(list);
    } catch { setScheduleClients([]); }
  };

  const loadTherapistProfile = async (therapistId) => {
    const data = await api(`/api/v1/therapists/${therapistId}`).catch(() => null);
    setTherapistProfile(data);
    const authLoc = await fetchAuthLocationProfile(therapistId);
    setLocationProfile(mergeLocationProfile(profile, authLoc, data));
  };

  const loadKPIs = async (view = false, therapistId) => {
    try {
      // Local date, not UTC — toISOString() rolls over at GMT midnight and would
      // count "today" wrongly for anyone east or west of Greenwich.
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const assignments = await api(`/api/v1/therapy-management/assignments?therapistId=${therapistId}`).catch(() => []);
      const activeClients = (Array.isArray(assignments) ? assignments : []).length;

      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      const allCalls = (Array.isArray(calls) ? calls : []).filter(c => !isCancelled(c));
      // The API field is `scheduledTime`; scheduledAt/startsAt are legacy names
      // that no response carries, so this count was permanently 0 no matter how
      // many sessions were booked for today.
      const sameLocalDay = (raw) => {
        if (!raw) return false;
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) return false;
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === today;
      };
      const todaySessions = allCalls.filter(
        c => String(c.status || '').toLowerCase() !== 'declined'
          && sameLocalDay(c.scheduledTime || c.scheduledAt || c.startsAt),
      ).length;
      const total = allCalls.length;
      const done = allCalls.filter(c => c.status === 'completed').length;
      const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

      const notes = await api(`/api/v1/clinical-notes?therapistId=${therapistId}`).catch(() => []);
      const noteList = Array.isArray(notes) ? notes : [];
      // Jackson strips the `is` prefix from boolean getters, so the API sends
      // `draft` — `n.isDraft` was undefined and this was always 0 too.
      const pendingNotes = noteList.filter(n => n.draft ?? n.isDraft).length;
      const totalNotes = noteList.length;

      setKpis({
        activeClients,
        todaySessions,
        pendingNotes,
        completionRate,
        totalSessions: total,
        totalNotes,
      });
    } catch (e) {
      console.error('KPI error:', e);
    }
  };

  const loadTodaySchedule = async (view = false, therapistId) => {
    try {
      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      // Local date, not UTC — toISOString() rolls over at GMT midnight and would
      // count "today" wrongly for anyone east or west of Greenwich.
      const now = new Date();
      const todayCalls = (Array.isArray(calls) ? calls : [])
        .filter(c => !isCancelled(c) && startOf(c).toDateString() === now.toDateString())
        .sort((a, b) => startOf(a) - startOf(b));
      setTodayAppointments(todayCalls);
    } catch (e) { console.error('Today schedule error:', e); }
  };

  const loadUpcomingAppointments = async (view = false, therapistId) => {
    try {
      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      const now = new Date();
      const upcoming = (Array.isArray(calls) ? calls : [])
        .filter(c => !isCancelled(c) && isStillToCome(c))
        .sort((a, b) => startOf(a) - startOf(b))
        .slice(0, 5);
      setUpcomingAppointments(upcoming);
    } catch (e) { console.error('Upcoming appointments error:', e); }
  };

  const loadMonthAppointmentKeys = async (view = false, therapistId) => {
    try {
      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      const keys = new Set();
      (Array.isArray(calls) ? calls : []).filter(c => !isCancelled(c)).forEach(c => {
        const dt = startOf(c);
        if (dt.getFullYear() > 1970) keys.add(calDayKey(dt.getFullYear(), dt.getMonth(), dt.getDate()));
      });
      setMonthAppointmentKeys(keys);
    } catch (e) { console.error('Month appointments error:', e); }
  };

  const loadClientProgress = async (view = false, therapistId) => {
    try {
      const assignments = await api(`/api/v1/therapy-management/assignments?therapistId=${therapistId}`).catch(() => []);
      const clientIds = (Array.isArray(assignments) ? assignments : []).map(a => a.clientId).filter(Boolean);
      if (clientIds.length === 0) { setClientProgress([]); return; }

      const progressList = [];
      for (const cid of clientIds.slice(0, 6)) {
        try {
          const data = await fetchPersonProfile(cid);
          if (!data) continue;
          const enriched = await enrichClientRecord(cid, { id: cid, ...data });
          const noteCount = enriched.noteCount ?? 0;
          // Progress used to be `Math.min(95, 20 + noteCount * 7)` — a count of
          // the notes the THERAPIST had written, which says nothing about how the
          // client is doing and rises even as someone deteriorates. Measure the
          // change in the client's own wellbeing readings instead; null when
          // there aren't enough of them to say anything honest.
          const [moodRows, noteRows, goalRows, sessionRows] = await Promise.all([
            api(`/api/v1/patients/${cid}/daily-feelings`).catch(() => []),
            api(`/api/v1/clinical-notes?clientId=${cid}`).catch(() => []),
            api(`/api/v1/therapy-management/goals?clientId=${cid}`).catch(() => []),
            api(`/api/v1/scheduled-calls?clientId=${cid}`).catch(() => []),
          ]);

          // ── One number, computed the same way on both dashboards ───────────
          // The therapist used to show `calculateClientProgress` (a mood trend
          // against baseline) while the CLIENT saw the composite of four
          // dimensions from buildProgressMetrics. Same client, two different
          // percentages — and the therapist's went null whenever there were too
          // few readings, which is why this panel read "No client data yet"
          // while the client was looking at 29%.
          //
          // Both now go through buildProgressMetrics/overallProgressScore.
          const metrics = buildProgressMetrics({
            moodEntries: moodRows,
            notes: noteRows,
            goals: Array.isArray(goalRows) ? goalRows : [],
            sessions: Array.isArray(sessionRows) ? sessionRows : [],
          });
          const progress = overallProgressScore(metrics);
          // Kept for the wording ("improving"/"stable"), which is trend-based
          // and has no equivalent in the composite score.
          const progressStat = calculateClientProgress(moodRows, noteRows);
          const lastDt = toFirestoreDate(enriched.lastSession);
          const lastSession = lastDt ? lastDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No sessions yet';
          // Newest six mood values, oldest-first, for the card's sparkline.
          // Drawn only when there are at least two — a single point is a dot
          // pretending to be a trend.
          const recentMoods = (Array.isArray(moodRows) ? moodRows : [])
            .slice(0, 6)
            .map((m) => Number(m?.moodValue ?? m?.mood_value))
            .filter(Number.isFinite)
            .reverse();

          progressList.push({
            cid, name: enriched.name || getClientDisplayName(enriched), progress,
            recentMoods,
            progressStat, progressText: progressLabel(progressStat),
            lastSession, noteCount, therapistName: 'Assigned', therapyType: enriched.therapyTypeLabel || 'Not set',
          });
        } catch {}
      }
      setClientProgress(progressList);
    } catch (e) { console.error('Client progress error:', e); }
  };

  const loadWeeklyData = async (view = false, therapistId) => {
    try {
      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      const monthMap = {};
      (Array.isArray(calls) ? calls : []).filter(c => !isCancelled(c)).forEach(c => {
        const dt = new Date(c.scheduledTime || c.scheduledAt || c.startsAt || NaN);
        // A session whose date will not parse cannot be placed on a timeline.
        // It used to fall back to epoch 0 and create a "Jan 70" column that sat
        // to the left of every real month and flattened the chart.
        if (Number.isNaN(dt.getTime()) || dt.getTime() <= 0) return;
        // Sortable key, separate from the label: keying by "Sep 26" alone means
        // the buckets come back in INSERTION order, so slice(-12) took the last
        // twelve rows seen rather than the twelve most recent months.
        const sortKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        if (!monthMap[sortKey]) monthMap[sortKey] = { day: label, sessions: 0, notes: 0 };
        monthMap[sortKey].sessions++;
        if (c.status === 'completed') monthMap[sortKey].notes++;
      });
      const monthKeys = Object.keys(monthMap).sort();
      if (monthKeys.length === 0) { setWeeklyData([{ day: 'No sessions yet', sessions: 0, notes: 0 }]); return; }
      setWeeklyData(monthKeys.slice(-12).map(k => monthMap[k]));
    } catch { setWeeklyData([{ day: 'No sessions yet', sessions: 0, notes: 0 }]); }
  };

  const loadRecentActivities = async (view = false, therapistId) => {
    try {
      const activities = [];
      const calls = await api(`/api/v1/scheduled-calls?therapistId=${therapistId}`).catch(() => []);
      (Array.isArray(calls) ? calls : []).slice(0, 5).forEach(c => {
        const dt = new Date(c.scheduledTime || c.scheduledAt || c.startsAt || NaN);
        const completed = c.status === 'completed';
        activities.push({
          kind: completed ? 'session_completed' : 'session_scheduled',
          icon: completed ? '✅' : '📅',
          text: `Session with ${c.clientName || 'client'} ${completed ? 'completed' : isCancelled(c) ? 'cancelled' : 'scheduled'}`,
          time: timeAgo(dt), ts: dt.getTime(),
          bg: completed ? '#ecfdf5' : '#eff6ff', border: completed ? '#a7f3d0' : '#bfdbfe', iconBg: completed ? '#d1fae5' : '#dbeafe',
        });
      });
      const notes = await api(`/api/v1/clinical-notes?therapistId=${therapistId}`).catch(() => []);
      (Array.isArray(notes) ? notes : []).slice(0, 3).forEach(n => {
        const dt = new Date(n.createdAt || NaN);
        activities.push({
          kind: 'note', icon: '📝', text: `Note saved for client`,
          time: timeAgo(dt), ts: dt.getTime(), bg: '#faf5ff', border: '#e9d5ff', iconBg: '#f3e8ff',
        });
      });
      activities.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      setRecentActivities(activities.slice(0, 12));
    } catch (e) { console.error('Recent activities error:', e); }
  };

  const loadNotifications = () => {
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const uid = await AsyncStorage.getItem('th.userId');
        const notifs = await api(`/api/v1/notifications/events?userId=${uid}&limit=10`).catch(() => []);
        const list = Array.isArray(notifs) ? notifs : [];
        if (!cancelled) {
          setNotifications(list);
          setUnreadNotifications(list.filter(n => !n.read && n.status !== 'read').length);
        }
      } catch {}
    };
    poll();
    const id = setInterval(poll, 60_000);
    return () => { cancelled = true; clearInterval(id); };
  };

  const formatTime12 = (timestamp) => {
    const dt = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp || Date.now());
    return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const formatDateShort = (timestamp) => {
    const dt = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp || Date.now());
    const today = new Date();
    if (dt.toDateString() === today.toDateString()) return 'Today';
    const tmrw = new Date();
    tmrw.setDate(tmrw.getDate() + 1);
    if (dt.toDateString() === tmrw.toDateString()) return 'Tomorrow';
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  // Mark a session complete. Nothing in the platform ever moved a scheduled call
  // out of 'scheduled'/'in_progress', so Completion Rate here and "Sessions
  // Completed" on the client dashboard sat at 0 permanently. The backend PATCH
  // already accepts the status and enforces therapist/client ownership.
  const markSessionComplete = async (appt) => {
    if (!appt?.id || completingId) return;
    setCompletingId(appt.id);
    try {
      const uid = await AsyncStorage.getItem('th.userId');
      await api(`/api/v1/scheduled-calls/${appt.id}`, {
        method: 'PATCH',
        body: { status: 'completed', updatedBy: uid || null },
      });
      const applyDone = (list) => list.map(a => (a.id === appt.id ? { ...a, status: 'completed' } : a));
      setTodayAppointments(applyDone);
      setUpcomingAppointments(applyDone);
      setKpis(prev => {
        const done = Math.round((prev.completionRate / 100) * prev.totalSessions) + 1;
        return {
          ...prev,
          completionRate: prev.totalSessions > 0 ? Math.round((done / prev.totalSessions) * 100) : 0,
        };
      });
    } catch (e) {
      console.error('Could not mark session complete:', e);
      Alert.alert('Error', 'Could not mark this session complete. Please try again.');
    } finally {
      setCompletingId(null);
    }
  };

  const getSessionStatus = (appt) => {
    if (appt.status === 'completed') return 'completed';
    const dt = appt.scheduledTime?.toDate ? appt.scheduledTime.toDate() : new Date(appt.scheduledTime);
    return dt > new Date() ? 'upcoming' : 'scheduled';
  };

  const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1).getDay();

  const calCells = () => {
    const total = daysInMonth(calDate);
    const firstDay = firstDayOfMonth(calDate);
    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= total; d++) cells.push(d);
    return cells;
  };

  /**
   * What needs this therapist now, from data already loaded.
   *
   * Mirrors the web panel: unconfirmed sessions, unfinished notes, clients
   * trending down, and anyone not seen in a month. Declared with the other
   * derived values so it can never sit below an early return.
   */
  const attentionItems = useMemo(() => {
    const items = [];

    const unconfirmed = (upcomingAppointments || []).filter(
      (a) => String(a?.status || '').toLowerCase() === 'pending',
    );
    if (unconfirmed.length) {
      items.push({
        key: 'confirm',
        icon: 'time-outline',
        fg: '#9a4f08', bg: '#fdeee0',
        label: `${unconfirmed.length} session${unconfirmed.length > 1 ? 's' : ''} awaiting confirmation`,
        detail: 'Clients cannot join until you confirm.',
        screen: 'TherapistAppointments',
      });
    }

    if (kpis.pendingNotes > 0) {
      items.push({
        key: 'notes',
        icon: 'document-text-outline',
        fg: '#5b21a6', bg: '#f0e9fd',
        label: `${kpis.pendingNotes} clinical note${kpis.pendingNotes > 1 ? 's' : ''} to finish`,
        detail: 'Drafts are not part of the record until signed.',
        screen: 'TherapistNotes',
      });
    }

    // `progress` is the object calculateClientProgress returns, not a number.
    const declining = (clientProgress || []).filter(
      (c) => c?.progress?.direction === 'declining',
    );
    if (declining.length) {
      items.push({
        key: 'declining',
        icon: 'trending-down-outline',
        fg: '#a52121', bg: '#fde8e8',
        label: `${declining.length} client${declining.length > 1 ? 's' : ''} trending down`,
        detail: declining.slice(0, 3).map((c) => c.name).filter(Boolean).join(', '),
        screen: 'TherapistMood',
      });
    }

    const stale = (clientProgress || []).filter((c) => {
      const d = c?.lastSession ? new Date(c.lastSession) : null;
      if (!d || Number.isNaN(d.getTime())) return false;
      return (Date.now() - d.getTime()) / 86400000 > 30;
    });
    if (stale.length) {
      items.push({
        key: 'stale',
        icon: 'people-outline',
        fg: '#1a3ea8', bg: '#e4ecfb',
        label: `${stale.length} client${stale.length > 1 ? 's' : ''} not seen in over a month`,
        detail: stale.slice(0, 3).map((c) => c.name).filter(Boolean).join(', '),
        screen: 'TherapistClients',
      });
    }

    return items;
  }, [upcomingAppointments, kpis.pendingNotes, clientProgress]);

  const greeting = () => {
    const h = currentTime.getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadDashboardData();
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={TherapistColors.primary} />
        <Text style={styles.loadingText}>Loading dashboard…</Text>
      </View>
    );
  }

  const displayName = therapistProfile?.name || profile?.name || 'Therapist';
  const sessionChart = chartFromMonthly(weeklyData);
  const breakdownChart = barFromMonthly(weeklyData);
  // Whole numbers on the axis, each once: never more steps than the highest count.
  const axisSteps = Math.max(1, Math.min(4, ...[Math.max(1, ...weeklyData.map((m) => m.sessions || 0))]));
  // Grey when there is nothing to report, so "no data" never looks like a score.
  const progressColor = (pct) =>
    (pct === null || pct === undefined) ? '#94a3b8'
      : pct >= 70 ? '#10b981'
      : pct >= 40 ? '#f59e0b'
      : TherapistColors.primary;

  const isPastCalDay = (day) => {
    if (!day) return false;
    const d = new Date(calDate.getFullYear(), calDate.getMonth(), day);
    d.setHours(0, 0, 0, 0);
    return d < startOfToday();
  };

  const handleCalDayPress = (day) => {
    if (!day || isPastCalDay(day)) {
      if (day) Alert.alert('Invalid date', 'You cannot schedule calls in the past.');
      return;
    }
    const date = new Date(calDate.getFullYear(), calDate.getMonth(), day);
    const key = calDayKey(date.getFullYear(), date.getMonth(), date.getDate());
    if (monthAppointmentKeys.has(key)) {
      navigation.navigate('TherapistSchedule');
      return;
    }
    setScheduleModalDate(date);
    setShowScheduleModal(true);
  };

  const visibleActivities = activitiesExpanded
    ? recentActivities
    : recentActivities.slice(0, 5);

  const profilePhoto = therapistProfile?.photoURL || profile?.photoURL;

  const renderProfileAvatar = (size = 48, onPress) => {
    const radius = size / 2;
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={onPress ? 0.8 : 1}
        disabled={!onPress}
        style={[styles.avatarCircle, { width: size, height: size, borderRadius: radius }]}
      >
        {profilePhoto && !photoFailed ? (
          <Image
            source={{ uri: resolveFileUrl(profilePhoto) }}
            style={{ width: size, height: size, borderRadius: radius }}
            // Truthy but unloadable left a solid violet block with no icon and
            // no initials, which read as a broken settings button.
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <Text style={[styles.avatarLetter, { fontSize: size * 0.42 }]}>
            {displayName[0]?.toUpperCase()}
          </Text>
        )}
      </TouchableOpacity>
    );
  };


  return (
    <LinearGradient colors={['#f3f8f6', '#f5f7fa', '#eef6f1', '#cdeed8']} locations={[0, 0.35, 0.75, 1]} style={{ flex: 1 }}>
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 90 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[TherapistColors.primary]} />
      }
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.menuBtn} onPress={() => navigation.openDrawer?.()} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel="Open menu" hitSlop={6}>
          <Ionicons name="menu" size={30} color="#1d4a2c" />
        </TouchableOpacity>
        <NessaHubHeartLogo width={Math.min(190, width - 196)} tagline={false} />
        <View style={styles.topRight}>
          <View style={styles.bell}><NotificationBellButton screen="TherapistNotifications" tint="#1d4a2c" /></View>
          {renderProfileAvatar(46, () => navigation.navigate('TherapistSettings'))}
        </View>
      </View>

      <View style={styles.header}>
        {/* Behind the header content, faded left-to-right so the
            greeting stays on a near-solid surface. */}
        <HeroArt
          source={require('../../../assets/clinician-hero.jpg')}
          width={150}
          opacity={1}
        />
        <LinearGradient colors={['#e2f8ec', 'rgba(226,248,236,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.heroFade} pointerEvents="none" />
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greetingText}>{greeting()},</Text>
            <Text style={styles.nameText}>{displayName}</Text>
            {therapistProfile?.specialization && (
              <Text style={styles.specializationText}>{therapistProfile.specialization}</Text>
            )}
            <Text style={styles.clockText}>
              {currentTime.toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
              })}
            </Text>
            <Text style={styles.dateText}>
              {currentTime.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </Text>
          </View>
          {/* The bell and the avatar were both here AND in the drawer. One
              of each is enough, and the drawer is where a profile belongs. */}
        </View>
        <View style={styles.todayPill}>
          <Ionicons name="calendar-outline" size={14} color={TherapistColors.primary} />
          <Text style={styles.todayPillText}>
            {kpis.todaySessions === 0
              ? 'No sessions scheduled today'
              : `${kpis.todaySessions} session${kpis.todaySessions > 1 ? 's' : ''} today`}
          </Text>
        </View>
        {/* What your clients currently see. Set in Settings → Availability; it
            was written there and read by nothing, so there was no way to tell
            from anywhere what you were showing them. */}
        {clinicianStatusOf(therapistProfile) ? (
          <TouchableOpacity
            style={styles.statusPill}
            onPress={() => navigation.navigate('TherapistSettings')}
            activeOpacity={0.8}
          >
            <ClinicianStatusBadge status={therapistProfile} style={{ marginTop: 0 }} />
            <Text style={styles.statusPillNote}>shown to your clients</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.kpiRow}>
        {[
          { label: 'Active Clients', value: kpis.activeClients, sub: 'Currently assigned', icon: 'people', color: '#3b82f6', bg: '#eff6ff' },
          { label: "Today's Sessions", value: kpis.todaySessions, sub: 'Scheduled today', icon: 'calendar', color: '#2f7d5f', bg: '#f0fdf4' },
          { label: 'Total Sessions', value: kpis.totalSessions, sub: 'All time', icon: 'pulse', color: '#0d9488', bg: '#f0fdfa' },
          { label: 'Total Notes', value: kpis.totalNotes, sub: 'Clinical notes', icon: 'document-text', color: '#6366f1', bg: '#eef2ff' },
          { label: 'Pending Notes', value: kpis.pendingNotes, sub: 'Drafts to complete', icon: 'time', color: '#a855f7', bg: '#fdf4ff' },
          { label: 'Completion Rate', value: `${kpis.completionRate}%`, sub: 'All time', icon: 'trending-up', color: '#734e12', bg: '#fffbeb' },
        ].map(({ label, value, sub, icon, color, bg }) => (
          <TouchableOpacity
            key={label}
            style={styles.kpiCard}
            activeOpacity={0.85}
            onPress={() => KPI_NAV[label] && navigation.navigate(KPI_NAV[label])}
          >
            <LinearGradient colors={['rgba(255,255,255,0)', `${color}14`]} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <View style={[styles.kpiIconWrap, { backgroundColor: bg }]}>
              <Ionicons name={`${icon}-outline`} size={22} color={color} />
            </View>
            <Text style={styles.kpiValue}>{value}</Text>
            <Text style={styles.kpiLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {label}
            </Text>
            <Text style={styles.kpiSub} numberOfLines={1}>
              {sub}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ── Quick actions ──
          Circle buttons, one colour each, matching web. Every pair is measured
          against its own tint — the lowest here is amber at 5.29:1. Mobile had
          no equivalent at all: reaching Notes or Check-ins meant opening the
          drawer first. */}
      <View>
        <Text style={styles.heading}>Quick actions</Text>
        <View style={styles.quickGrid}>
          {[
            { label: 'Clients',    icon: 'people-outline',        screen: 'TherapistClients',   fg: '#1a3ea8' },
            { label: 'Notes',      icon: 'document-text-outline', screen: 'TherapistNotes',     fg: '#5b21a6' },
            { label: 'Moods',      icon: 'heart-outline',         screen: 'TherapistMood',      fg: '#a52121' },
            { label: 'Check-ins',  icon: 'clipboard-outline',     screen: 'TherapistCheckIns',  fg: '#0f5f5c' },
            { label: 'Video',      icon: 'videocam-outline',      screen: 'TherapistVideo',     fg: '#0b5c86' },
            { label: 'Resources',  icon: 'book-outline',          screen: 'TherapistResources', fg: '#8a5a04' },
            { label: 'Schedule',   icon: 'calendar-outline',      screen: 'TherapistSchedule',  fg: '#12602f' },
            { label: 'Wellness',   icon: 'leaf-outline',          screen: 'TherapistWellness',  fg: '#9a4f08' },
            { label: 'Prescriptions', icon: 'medkit-outline',     screen: 'TherapistPrescriptions', fg: '#7a3fd0' },
            { label: 'E-Pharmacy', icon: 'storefront-outline',    onPress: () => setShowEPharmacy(true), fg: '#0f5f5c' },
          ].map(({ label, icon, screen, onPress, fg }) => (
            <TouchableOpacity
              key={label}
              style={styles.quickItem}
              activeOpacity={0.75}
              onPress={onPress || (() => navigation.navigate(screen))}
            >
              <Ionicons name={icon} size={27} color={fg} />
              <Text style={styles.quickLabel} numberOfLines={1}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Today's Schedule</Text>
          <TouchableOpacity onPress={() => navigation.navigate('TherapistSchedule')}>
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>
        {todayAppointments.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="Calendar" tone="sky" size={26} /></View>
            <Text style={styles.emptyText}>No sessions scheduled for today</Text>
          </View>
        ) : (
          todayAppointments.map((appt) => {
            const status = getSessionStatus(appt);
            return (
              <View key={appt.id} style={styles.apptItem}>
                <View style={styles.apptTimeBox}>
                  <Text style={styles.apptTime}>{formatTime12(appt.scheduledTime)}</Text>
                  <Text style={styles.apptDateLbl}>Today</Text>
                </View>
                <View style={styles.apptInfo}>
                  <Text style={styles.apptClientName}>{appt.clientName || 'Client'}</Text>
                  <Text style={styles.apptType}>
                    {appt.sessionType || appt.callType || sessionKind(appt)} · {appt.durationMinutes || appt.duration || 50} min
                  </Text>
                </View>
                {status === 'scheduled' ? (
                  // Only once the session time has passed — a future session has
                  // nothing to complete.
                  <TouchableOpacity
                    onPress={() => markSessionComplete(appt)}
                    disabled={completingId === appt.id}
                    style={styles.markCompleteBtn}
                    activeOpacity={0.8}
                  >
                    {completingId === appt.id ? (
                      <ActivityIndicator size="small" color="#047857" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle-outline" size={14} color="#047857" />
                        <Text style={styles.markCompleteTxt}>Complete</Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : (
                  <Ionicons
                    name={status === 'completed' ? 'checkmark-circle' : 'time-outline'}
                    size={20}
                    color={status === 'completed' ? TherapistColors.success : TherapistColors.primary}
                  />
                )}
              </View>
            );
          })
        )}
      </View>

      {upcomingAppointments.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upcoming Sessions</Text>
          {upcomingAppointments.map((appt) => (
            <View key={appt.id} style={styles.upcomingItem}>
              <View style={styles.upcomingAvatar}>
                <Text style={styles.upcomingAvatarText}>{(appt.clientName || '?')[0].toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.upcomingClientName}>{appt.clientName || 'Client'}</Text>
                <Text style={styles.upcomingDateTime}>
                  {formatDateShort(appt.scheduledTime)} · {formatTime12(appt.scheduledTime)}
                </Text>
                <Text style={styles.upcomingType}>{appt.sessionType || sessionKind(appt)}</Text>
              </View>
              <View
                style={[
                  styles.upcomingBadge,
                  {
                    backgroundColor:
                      formatDateShort(appt.scheduledTime) === 'Today' ? '#eff6ff' : '#f8fafc',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.upcomingBadgeText,
                    {
                      color:
                        formatDateShort(appt.scheduledTime) === 'Today'
                          ? TherapistColors.primary
                          : TherapistColors.textLight,
                    },
                  ]}
                >
                  {formatDateShort(appt.scheduledTime) === 'Today' ? 'Today' : 'Upcoming'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* ── Needs your attention ──
          The triage panel from web. Built from data already loaded, and says
          so plainly when there is nothing rather than hiding the section. */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Needs your attention</Text>
        {attentionItems.length === 0 ? (
          <Text style={styles.attnClear}>
            You are all clear — no unconfirmed sessions, unfinished notes or clients at risk.
          </Text>
        ) : attentionItems.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={styles.attnRow}
            activeOpacity={0.75}
            onPress={() => item.screen && navigation.navigate(item.screen)}
          >
            <View style={[styles.attnIcon, { backgroundColor: item.bg }]}>
              <Ionicons name={item.icon} size={16} color={item.fg} />
            </View>
            <View style={styles.attnText}>
              <Text style={styles.attnLabel}>{item.label}</Text>
              {item.detail ? <Text style={styles.attnDetail}>{item.detail}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={15} color="#9aa0b2" />
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.inset}>
      {/* Counted server-side; the model only writes the sentence over those
          figures, so the card is right even when the model is not there. The
          server sends web links, so the screen names are mapped here. */}
      <DailyBriefCard
        navigation={navigation}
        accent={TherapistColors.primary}
        routeFor={(key) => ({
          sessions: 'TherapistAppointments',
          unread_messages: 'TherapistMessages',
          checked_in: 'TherapistMood',
          draft_notes: 'TherapistNotes',
          followups_to_review: 'TherapistCheckIns',
        }[key])}
      />
      </View>

      {/* Transcribed sessions whose notes are not saved yet. */}
      <View style={{ paddingHorizontal: 16 }}><SessionsToReviewMobile accent={TherapistColors.primary} /></View>

      <View style={styles.inset}>
      {/* The companion to the brief's unread count: which of them need you
          first. Sorted on request, because it costs a model call per message. */}
      <InboxTriageCard
        accent={TherapistColors.primary}
        onOpen={() => navigation.navigate('TherapistMessages')}
      />
      </View>

      {/* One card, not two. Location and weather answer the same question —
          "where am I working today and what is it like" — and as two separate
          surfaces with their own padding and borders the row read as clutter. */}
      <View style={styles.metaCard}>
        <View style={styles.metaCardLeft}>
          <LocationSummaryCardMobile
            embedded
            profile={locationProfile || mergeLocationProfile(profile, therapistProfile)}
            onEdit={() => navigation.navigate('TherapistSettings')}
          />
        </View>
      </View>

      {/* Full width under the location card: squeezed into half the row it
          wrapped the temperature and condition one letter per line. */}
      <WeatherCardMobile profile={locationProfile || mergeLocationProfile(profile, therapistProfile)} />

      <View style={styles.card}>
        <View style={styles.calHeader}>
          <TouchableOpacity onPress={() => setCalDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}>
            <Ionicons name="chevron-back" size={20} color={TherapistColors.text} />
          </TouchableOpacity>
          <Text style={styles.calMonth}>
            {calDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
          <TouchableOpacity onPress={() => setCalDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}>
            <Ionicons name="chevron-forward" size={20} color={TherapistColors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.calGrid}>
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
            <Text key={d} style={styles.calDayLabel}>{d}</Text>
          ))}
          {calCells().map((day, i) => {
            const isToday =
              day &&
              calDate.getMonth() === new Date().getMonth() &&
              calDate.getFullYear() === new Date().getFullYear() &&
              day === new Date().getDate();
            const key = day
              ? calDayKey(calDate.getFullYear(), calDate.getMonth(), day)
              : null;
            const hasAppt = key && monthAppointmentKeys.has(key);
            const isPast = isPastCalDay(day);
            return (
              <TouchableOpacity
                key={i}
                style={[
                  styles.calCell,
                  !day && styles.calCellEmpty,
                  isToday && styles.calCellToday,
                  hasAppt && !isToday && styles.calCellHasAppt,
                  isPast && styles.calCellPast,
                ]}
                disabled={!day || isPast}
                onPress={() => handleCalDayPress(day)}
                activeOpacity={0.75}
              >
                {day ? (
                  <>
                    <Text
                      style={[
                        styles.calDayNum,
                        isToday && styles.calDayNumToday,
                        isPast && styles.calDayNumPast,
                      ]}
                    >
                      {day}
                    </Text>
                    {hasAppt && !isToday ? <View style={styles.calDot} /> : null}
                  </>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.calLegend}>
          <View style={styles.calLegendDot} />
          <Text style={styles.calLegendText}>Tap empty day to schedule · dot = has session</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Client Progress Overview</Text>
          {clientProgress.length > 0 && (
            <TouchableOpacity onPress={() => navigation.navigate('TherapistClients')}>
              <Text style={styles.seeAll}>Clients</Text>
            </TouchableOpacity>
          )}
        </View>
        {clientProgress.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="HeartCardiogram" tone="rose" size={26} /></View>
            <Text style={styles.emptyText}>No client data yet</Text>
            <Text style={styles.emptySubtext}>Progress appears once clients have therapy notes</Text>
          </View>
        ) : (
          clientProgress.map((c) => {
            const color = progressColor(c.progress);
            const pct = c.progress === null || c.progress === undefined ? null : c.progress;
            const declining = c.progressStat?.direction === 'declining';
            return (
              <TouchableOpacity
                key={c.cid}
                style={styles.progCard}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('TherapistClients')}
              >
                <View style={[styles.progIcon, { backgroundColor: `${color}1f` }]}>
                  <Ionicons
                    name={declining ? 'trending-down' : 'trending-up'}
                    size={22}
                    color={color}
                  />
                </View>

                <View style={styles.progBody}>
                  <Text style={styles.progLabel} numberOfLines={1}>{c.name}</Text>
                  <View style={styles.progValueRow}>
                    {/* No readings yet means no number — printing 0% or a
                        made-up figure is what made the bar contradict the
                        client's own entries. */}
                    <Text style={styles.progValue}>{pct === null ? '—' : pct}</Text>
                    {pct === null ? null : <Text style={styles.progOutOf}>/ 100</Text>}
                  </View>
                  <Text style={[styles.progTrend, { color }]} numberOfLines={1}>
                    {c.progressText || 'Not enough data'}
                  </Text>
                </View>

                <ProgressSpark points={c.recentMoods} color={color} />
              </TouchableOpacity>
            );
          })
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Recent Activity</Text>
          {recentActivities.length > 5 && (
            <TouchableOpacity onPress={() => setActivitiesExpanded((v) => !v)}>
              <Text style={styles.seeAll}>{activitiesExpanded ? 'Show less' : 'See more'}</Text>
            </TouchableOpacity>
          )}
        </View>
        {recentActivities.length === 0 ? (
          <EmptyLineMobile icon="Heartbeat" tone="rose" style={styles.emptySubtext}>No recent activity yet</EmptyLineMobile>
        ) : (
          visibleActivities.map((a, i) => (
            <View
              key={i}
              style={[styles.activityItem, { backgroundColor: a.bg, borderColor: a.border }]}
            >
              <View style={[styles.activityIconWrap, { backgroundColor: a.iconBg }]}>
                <Text style={styles.activityIcon}>{a.icon}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.activityText}>{a.text}</Text>
                <Text style={styles.activityTime}>{a.time}</Text>
              </View>
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Session Activity (All Time)</Text>
        <Text style={styles.cardHint}>By month</Text>
        <LineChart
          data={sessionChart}
          width={CHART_W}
          height={170}
          chartConfig={chartConfig}
          fromZero
          segments={axisSteps}
          bezier
          style={{ borderRadius: 10, marginTop: 8 }}
          withDots
          withShadow={false}
          withInnerLines={false}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Session Breakdown</Text>
        <BarChart
          data={breakdownChart}
          width={CHART_W}
          height={170}
          chartConfig={chartConfig}
          fromZero
          segments={axisSteps}
          style={{ borderRadius: 10, marginTop: 8 }}
          withInnerLines={false}
          showValuesOnTopOfBars={false}
        />
      </View>

      <View style={styles.inset}>
      {/* Therapists have no analytics screen; this is their period-on-period
          view, counted from scheduled sessions and clinical notes. */}
      <PracticeAnalyticsCard accent={TherapistColors.primary} />
      </View>

      <ClientEPharmacyModal
        visible={showEPharmacy}
        onClose={() => setShowEPharmacy(false)}
        therapistId={myId}
      />

      <TherapistScheduleCallModal
        visible={showScheduleModal}
        initialDate={scheduleModalDate}
        cachedClients={scheduleClients}
        onClose={() => {
          setShowScheduleModal(false);
          setScheduleModalDate(null);
        }}
        onScheduled={() => {
          loadDashboardData();
          loadScheduleClientsCache();
        }}
      />

      <Modal visible={showNotifications} transparent animationType="fade" onRequestClose={() => setShowNotifications(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowNotifications(false)}>
          <Pressable style={styles.notifPanel} onPress={(e) => e.stopPropagation()}>
            <View style={styles.notifPanelHeader}>
              <Text style={styles.notifPanelTitle}>Notifications</Text>
              {unreadNotifications > 0 && (
                <Text style={styles.notifPanelNew}>{unreadNotifications} new</Text>
              )}
              <TouchableOpacity onPress={() => setShowNotifications(false)}>
                <Ionicons name="close" size={22} color={TherapistColors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 320 }}>
              {notifications.length === 0 ? (
                <Text style={styles.notifEmpty}>No notifications</Text>
              ) : (
                notifications.map((n) => (
                  <View key={n.id} style={[styles.notifRow, !n.read && styles.notifRowUnread]}>
                    <Text style={[styles.notifMsg, !n.read && styles.notifMsgUnread]}>
                      {n.message || n.title}
                    </Text>
                    <Text style={styles.notifTime}>
                      {n.createdAt?.toDate ? timeAgo(n.createdAt.toDate()) : ''}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Shared FAQ (backend /api/v1/faq) — same answers as the website. */}
      <FaqSection compact audience="clinician" />
      <View style={{ height: 24 }} />
    </ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: 'rgba(243,248,246,0.94)' }} />
      <AiAssistantFab clinician />
    </LinearGradient>
  );
};

const sessionKind = (appt) => (/couple/i.test(appt?.title || '') ? 'Couple' : 'Individual');

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent'},
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, backgroundColor: TherapistColors.background },
  loadingText: { color: TherapistColors.textSecondary, fontSize: 15, fontWeight: '500' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 12 },
  menuBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 4 },
  bell: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', boxShadow: '0px 3px 10px rgba(23,64,42,0.14)' },
  heroFade: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 151 },
  heading: { fontSize: 19, fontWeight: '800', color: '#1d4a2c', marginHorizontal: 20, marginTop: 16, marginBottom: 9 },
  inset: { marginHorizontal: 12, marginTop: 11, marginBottom: -14 },
  header: {
    overflow: 'hidden', marginHorizontal: 16, marginTop: 10, borderRadius: 24, padding: 16, backgroundColor: '#e2f8ec',
    borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 5px 16px rgba(23,64,42,0.12)',
  },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  headerRight: { alignItems: 'flex-end', gap: 10 },
  greetingText: { fontSize: 14, color: '#25483a', fontWeight: '600' },
  nameText: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4, color: '#1d4a2c', marginTop: 2 },
  specializationText: { fontSize: 12, color: '#6b6b6b', marginTop: 3 },
  clockText: { fontSize: 15, fontWeight: '700', color: '#0d0d0d', marginTop: 8 },
  dateText: { fontSize: 11, color: '#6b6b6b', marginTop: 2 },
  notifBtn: {
    padding: 9,
    position: 'relative',
    borderRadius: 999,
    backgroundColor: 'rgba(47, 125, 67,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(47, 125, 67,0.22)',
  },
  notifBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#c1121f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { fontSize: 9, fontWeight: '800', color: '#ffffff' },
  avatarCircle: { backgroundColor: '#d8efdd', borderWidth: 2.5, borderColor: '#ffffff', justifyContent: 'center', alignItems: 'center' },
  // White on the violet tile: 7.11:1. The previous near-black was 2.73:1.
  avatarLetter: { fontSize: 20, fontWeight: '800', color: '#2f7d43' },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  todayPillText: { fontSize: 13, color: TherapistColors.primary, fontWeight: '600' },
  // ── Quick actions ──
  // Circle buttons, one colour each, matching web. Four per row on a phone.
  // ── Client progress card ──
  progCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: 'rgba(15,20,36,0.06)',
  },
  progIcon: {
    width: 48, height: 48, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  // flex:1 on the text only — on the row it would stretch the icon.
  progBody: { flex: 1, minWidth: 0 },
  progLabel: { fontSize: 12.5, fontWeight: '600', color: '#656b7d' },
  progValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 1 },
  progValue: { fontSize: 21, fontWeight: '800', color: '#15173a', lineHeight: 25 },
  progOutOf: { fontSize: 12.5, fontWeight: '600', color: '#7b8190' },
  progTrend: { fontSize: 11.5, fontWeight: '700', marginTop: 1 },
  progSpark: { flexShrink: 0 },
  progSparkEmpty: { width: 68, flexShrink: 0 },

  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    marginTop: 8,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(15,20,36,0.05)',
  },
  statusPillNote: { fontSize: 11, color: '#5b6170' },   /* 6.20:1 */

  // ── Location + weather, one card ──
  metaCard: { borderRadius: 22, marginTop: 26, marginHorizontal: 16, marginBottom: 4, paddingVertical: 4, paddingHorizontal: 6, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(23,64,42,0.10)' },
  // flex on the halves, not the row, so the divider keeps its 1px.
  metaCardLeft: { flex: 1.35, minWidth: 0 },
  metaCardRight: { flex: 1, minWidth: 0 },
  metaDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginVertical: 12,
    backgroundColor: 'rgba(15,20,36,0.09)',
  },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16 },
  quickItem: {
    flexGrow: 1, flexBasis: '17%', alignItems: 'center', gap: 5, paddingVertical: 12, paddingHorizontal: 0, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(23,64,42,0.10)',
  },
  quickLabel: { fontSize: 10, fontWeight: '600', letterSpacing: -0.2, color: '#17302a', textAlign: 'center' },

  // ── Needs your attention ──
  attnClear: { fontSize: 12.5, lineHeight: 19, color: '#656b7d', marginTop: 8 },
  attnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(15,20,36,0.06)',
  },
  attnIcon: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  // flex:1 on the text only — on the row it stretches the icon.
  attnText: { flex: 1, minWidth: 0 },
  attnLabel: { fontSize: 13, fontWeight: '700', color: '#15173a' },
  attnDetail: { fontSize: 11.5, color: '#656b7d', marginTop: 1 },

  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginHorizontal: 16, marginTop: 11 },
  kpiCard: {
    flexGrow: 1, flexBasis: '30%', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 6, borderRadius: 22, overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(23,64,42,0.10)',
  },
  kpiIconWrap: { width: 38, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center' },
  kpiValue: { fontSize: 21, fontWeight: '800', color: '#17302a', marginTop: 3 },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: '#17302a', maxWidth: '100%' },
  kpiSub: { fontSize: 10.5, color: '#4d5f56', marginTop: 1 },
  card: {
    borderRadius: 22, marginHorizontal: 16, marginTop: 11, padding: 16, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.86)',
    borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(23,64,42,0.10)',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#17302a' },
  cardHint: { fontSize: 11, color: TherapistColors.textLight, marginTop: 2 },
  seeAll: { fontSize: 13, color: TherapistColors.primary, fontWeight: '600' },
  emptyState: { alignItems: 'center', paddingVertical: 20, gap: 8 },
  emptyText: { fontSize: 14, color: TherapistColors.textLight, fontWeight: '600' },
  emptySubtext: { fontSize: 12, color: TherapistColors.textLight, textAlign: 'center' },
  apptItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  apptTimeBox: { backgroundColor: 'rgba(207,169,97,0.12)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: 64, alignItems: 'center' },
  apptTime: { fontSize: 13, fontWeight: '700', color: TherapistColors.primary },
  apptDateLbl: { fontSize: 10, color: TherapistColors.textLight, marginTop: 2 },
  apptInfo: { flex: 1 },
  apptClientName: { fontSize: 14, fontWeight: '600', color: TherapistColors.text },
  markCompleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#a7f3d0',
    backgroundColor: '#ecfdf5',
    minWidth: 92,
    justifyContent: 'center',
  },
  markCompleteTxt: { fontSize: 12, fontWeight: '700', color: '#047857' },
  apptType: { fontSize: 12, color: TherapistColors.textLight, marginTop: 2 },
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  calMonth: { fontSize: 15, fontWeight: '700', color: TherapistColors.text },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calDayLabel: { width: '14.28%', textAlign: 'center', fontSize: 10, fontWeight: '700', color: TherapistColors.textLight, marginBottom: 6 },
  calCell: { width: '14.28%', height: 42, alignItems: 'center', justifyContent: 'center' },
  calCellEmpty: { opacity: 0 },
  calCellToday: { backgroundColor: 'rgba(207,169,97,0.12)', borderRadius: 8 },
  calCellHasAppt: { backgroundColor: '#dff3e6', borderRadius: 10 },
  calCellPast: { backgroundColor: 'transparent' },
  calDayNumPast: { color: '#8a9aa5', fontWeight: '500' },
  calDayNum: { fontSize: 13, color: TherapistColors.text, fontWeight: '500' },
  calDayNumToday: { color: TherapistColors.primary, fontWeight: '800' },
  calDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: TherapistColors.primary, marginTop: 2 },
  calLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  calLegendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: TherapistColors.primary },
  calLegendText: { fontSize: 11, color: TherapistColors.textLight },
  upcomingItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  upcomingAvatar: { width: 42, height: 42, borderRadius: 12, backgroundColor: TherapistColors.primary, justifyContent: 'center', alignItems: 'center' },
  upcomingAvatarText: { fontSize: 17, fontWeight: '700', color: '#ffffff' },
  upcomingClientName: { fontSize: 14, fontWeight: '600', color: TherapistColors.text },
  upcomingDateTime: { fontSize: 12, color: TherapistColors.textSecondary, marginTop: 2 },
  upcomingType: { fontSize: 11, color: TherapistColors.textLight, textTransform: 'capitalize' },
  upcomingBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  upcomingBadgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  progressItem: { marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  progressHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  progressAvatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  progressAvatarText: { fontSize: 12, fontWeight: '800', color: '#0d0d0d' },
  progressName: { flex: 1, fontSize: 14, fontWeight: '600', color: TherapistColors.text },
  progressPct: { fontSize: 14, fontWeight: '800' },
  progressBarBg: { height: 8, backgroundColor: '#e2e8f0', borderRadius: 4, overflow: 'hidden' },
  progressBarFill: { height: 8, borderRadius: 4 },
  progressMetaLine: { fontSize: 11, color: TherapistColors.textLight, marginTop: 4 },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  progressMetaText: { fontSize: 11, color: TherapistColors.textLight },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  activityIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: { fontSize: 18, lineHeight: 22 },
  activityText: { fontSize: 13, color: TherapistColors.text, fontWeight: '500', lineHeight: 18 },
  activityTime: { fontSize: 11, color: TherapistColors.textLight, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-start', paddingTop: 100, paddingHorizontal: 16 },
  notifPanel: { backgroundColor: 'rgba(255,255,255,0.72)', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#e2e8f0' },
  notifPanelHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', gap: 8 },
  notifPanelTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: TherapistColors.text },
  notifPanelNew: { fontSize: 12, color: TherapistColors.primary, fontWeight: '600' },
  notifEmpty: { padding: 24, textAlign: 'center', color: TherapistColors.textLight },
  notifRow: { padding: 12, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  notifRowUnread: { backgroundColor: 'rgba(207,169,97,0.10)' },
  notifMsg: { fontSize: 13, color: '#0d0d0d' },
  notifMsgUnread: { fontWeight: '700' },
  notifTime: { fontSize: 11, color: TherapistColors.textLight, marginTop: 4 },
});

export default TherapistHomeScreen;
