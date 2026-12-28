import { isStillToCome } from '../../utils/callState';
import useReloadOnReturn from '../../hooks/useReloadOnReturn';
import { usePlatformFeatures, featureOn, SCREEN_FEATURE } from '../../utils/platformFeatures';
import { isBookedSession } from '../../utils/sessionStatus';
import React, { useState, useEffect, useRef } from 'react';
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
  TextInput,
  Linking,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
  DeviceEventEmitter,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchClientData, getCachedClientData, getCachedTherapistData } from '../../services/clientDataService';
import { api, justSignedIn } from '../../services/apiClient';
import { POLICY_VERSION, POLICY_VERSION_KEY } from '../../services/privacyConsentService';
import { TherapyColors as Colors } from '../../constants/colors';
import { buildProgressMetrics, overallProgressScore } from '../../utils/clientDashboardMetrics';
import { BarChart, LineChart, PieChart } from 'react-native-chart-kit';
import NessaHubHeartLogo from '../../components/NessaHubHeartLogo';
import NotificationBellButton from '../../components/NotificationBellButton';
import { CalendarArt, TrophyArt, Ring, MiniBars, MiniLine } from '../../components/HomeArt';
import ClinicianStatusBadge from '../../components/ClinicianStatusBadge';
import { pickLocation } from '../../components/LocationSummaryCardMobile';
import { resolveFileUrl, avatarOf } from '../../utils/mediaUrl';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import TodaysMedsCardMobile from '../../components/TodaysMedsCardMobile';
import PhoneVerifyBannerMobile from '../../components/PhoneVerifyBannerMobile';
import { ClaimConfirmationsMobile } from '../../components/InsuranceMobile';
import { mergeLocationProfile, fetchAuthLocationProfile } from '../../utils/locationProfile';
import { ZC } from '../../constants/zencare';
import AiAssistantFab from '../../components/AiAssistantFab';

import FaqSection from '../../components/FaqSection';
import TransferConsentCard from '../../components/TransferConsentCard';
import { MyQuestionnairesMobile } from '../../components/MeasuresMobile';
import { MyIntakeFormsMobile } from '../../components/IntakeMobile';
import { localYmd } from '../../utils/localDate';
const { width } = Dimensions.get('window');

async function resolveMoodClientId(client) {
  return (await AsyncStorage.getItem('th.clientId')) || client?.id || (await AsyncStorage.getItem('th.userId'));
}

// NessaHub green leads, matching the login; red is only for crisis help.
const GREEN = '#2f7d43';
const GREEN_DARK = '#1d4a2c';
const GREEN_PALE = '#d8efdd';
const AMBER = '#b45309';

const chartConfig = {
  backgroundColor: Colors.surface,
  backgroundGradientFrom: Colors.surface,
  backgroundGradientTo: Colors.surface,
  decimalPlaces: 0,
  color: (opacity = 1) => Colors.primary,
  labelColor: () => Colors.textSecondary,
  style: { borderRadius: 12 },
};

function calculateTherapyProgress(therapyNotes) {
  if (!therapyNotes || therapyNotes.length === 0) {
    return { overallProgress: 0 };
  }
  const baseProgress = Math.min(50, therapyNotes.length * 5);
  const moodMultipliers = {
    'Depressed': 0.2, 'Sad': 0.3, 'Anxious': 0.4, 'Stressed': 0.5, 'Angry': 0.4,
    'Neutral': 0.7, 'Calm': 0.9, 'Hopeful': 0.95, 'Optimistic': 1.0, 'Excited': 1.0
  };
  const progressMultipliers = {
    'Worsened': 0.1, 'Slight Decline': 0.3, 'No Change': 0.5, 'Slight Improvement': 0.8,
    'Improved': 1.0, 'Significantly Improved': 1.2
  };
  let totalMood = 0, totalProgress = 0, totalRating = 0, validNotes = 0;
  therapyNotes.forEach(note => {
    if (note.mood && moodMultipliers[note.mood] !== undefined) {
      totalMood += moodMultipliers[note.mood];
      validNotes++;
    }
    if (note.progressAssessment && progressMultipliers[note.progressAssessment] !== undefined) {
      totalProgress += progressMultipliers[note.progressAssessment];
    }
    if (note.moodRating >= 1 && note.moodRating <= 10) totalRating += note.moodRating / 10;
  });
  const avgMood = validNotes > 0 ? totalMood / validNotes : 0.5;
  const avgProgress = validNotes > 0 ? totalProgress / validNotes : 0.5;
  const avgRating = validNotes > 0 ? totalRating / validNotes : 0.5;
  const qualityMultiplier = Math.max(0.1, Math.min(1.5,
    avgMood * 0.4 + avgProgress * 0.4 + avgRating * 0.2
  ));
  const monthsInTherapy = therapyNotes.length / 4;
  const timeBonus = Math.min(20, monthsInTherapy * 1);
  let consistencyBonus = 0;
  if (therapyNotes.length >= 3) {
    const recent = therapyNotes.slice(-3);
    const positiveCount = recent.filter(note =>
      (note.mood && ['Calm', 'Hopeful', 'Optimistic', 'Excited'].includes(note.mood)) ||
      (note.progressAssessment && ['Improved', 'Significantly Improved'].includes(note.progressAssessment)) ||
      (note.moodRating && note.moodRating >= 7)
    ).length;
    consistencyBonus = (positiveCount / 3) * 10;
  }
  const rawProgress = baseProgress + timeBonus + consistencyBonus;
  const finalProgress = Math.round(rawProgress * qualityMultiplier);
  return { overallProgress: Math.max(0, Math.min(100, finalProgress)) };
}

const CRISIS_HOTLINES = [
  // Ghana national crisis and emergency lines — the previous list was US-only
  // (988 / 741741 / 911) and unreachable from Ghana.
  { name: 'National Emergency — 112', desc: 'Police, ambulance & fire · 24/7 toll-free', tel: '112', icon: 'warning-outline' },
  { name: 'Mental Health Authority Helpline', desc: '0800 678 678 · toll-free, 24/7', tel: '0800678678', icon: 'call-outline' },
  { name: 'National Ambulance — 193', desc: 'Ambulance dispatch, nationwide', tel: '193', icon: 'medkit-outline' },
  { name: 'Accra Psychiatric Hospital', desc: '0302 228 688 · emergency psychiatric care', tel: '+233302228688', icon: 'business-outline' },
];

const MOOD_OPTIONS = [
  { emoji: '😄', label: 'Great', value: 9 },
  { emoji: '😊', label: 'Good', value: 7 },
  { emoji: '😐', label: 'Okay', value: 5 },
  { emoji: '😔', label: 'Low', value: 3 },
  { emoji: '😢', label: 'Sad', value: 2 },
  { emoji: '😰', label: 'Anxious', value: 4 },
];

const ClientHomeScreen = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const progressY = useRef(0);
  const [openPanel, setOpenPanel] = useState(null);
  const [storedProfile, setStoredProfile] = useState(null);
  const features = usePlatformFeatures();
  const [clientData, setClientData] = useState(null);
  // Psychiatry: the medical patient home's Prescriptions / E-Pharmacy shortcuts.
  const [isPsychiatry, setIsPsychiatry] = useState(false);
  useEffect(() => {
    let alive = true;
    api('/api/v1/medpsych/me')
      .then((r) => { if (alive) setIsPsychiatry(String(r?.careTrack || '').toLowerCase() === 'psychiatry'); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  // The signed-in account's name — the same source the drawer uses. Kept separate
  // because the patient-profile row returns a blank name for therapy clients.
  const [sessionName, setSessionName] = useState('');
  const [locationProfile, setLocationProfile] = useState(null);
  // The location found right after sign-in is saved after this screen loads:
  // refresh the card when it arrives instead of showing "Missing".
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('locationUpdated', async () => {
      try {
        const uid = await AsyncStorage.getItem('th.userId');
        const authLoc = uid ? await fetchAuthLocationProfile(uid) : null;
        if (authLoc) setLocationProfile((prev) => mergeLocationProfile(prev, authLoc));
      } catch (_) { /* keep what is shown */ }
    });
    return () => sub.remove();
  }, []);
  const [therapistData, setTherapistData] = useState(null);
  // An unloadable photo falls back to the initial rather than an empty circle.
  const [photoFailed, setPhotoFailed] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [clientGoals, setClientGoals] = useState([]);
  const [progressMetrics, setProgressMetrics] = useState([]);
  const [progressScore, setProgressScore] = useState(0);
  const [nextSession, setNextSession] = useState(null);
  const [scheduledDates, setScheduledDates] = useState(new Set());
  const [sessionsByMonth, setSessionsByMonth] = useState([]);
  const [moodTrendData, setMoodTrendData] = useState([]);
  const [therapyNotes, setTherapyNotes] = useState([]);
  const [upcomingCount, setUpcomingCount] = useState(0);
  const [allScheduledCalls, setAllScheduledCalls] = useState([]);
  const [selectedDateForModal, setSelectedDateForModal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const snapshotUnsubRef = useRef(null);

  // Emergency modal
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);

  // Mood check-in
  const [showMoodModal, setShowMoodModal] = useState(false);
  const [moodStep, setMoodStep] = useState(0); // 0=emoji, 1=journal
  const [selectedMood, setSelectedMood] = useState(null);
  const [moodJournal, setMoodJournal] = useState('');
  const [submittingMood, setSubmittingMood] = useState(false);

  // Mood distribution (pie chart)
  const [moodDistribution, setMoodDistribution] = useState([]);
  const [moodEntries, setMoodEntries] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const token = await AsyncStorage.getItem('th.token');
      if (!token) { setIsLoading(false); return; }
      try {
        await loadDashboardData();
        const clientId = await AsyncStorage.getItem('th.clientId') || await AsyncStorage.getItem('th.userId');
        const pollNextSession = async () => {
          if (cancelled) return;
          try {
            const calls = await api(`/api/v1/scheduled-calls?clientId=${clientId}`);
            const sessions = (Array.isArray(calls) ? calls : [])
              .filter(s => isBookedSession(s.status) && isStillToCome(s))
              .sort((a, b) => new Date(a.scheduledTime || a.scheduledAt || a.startsAt) - new Date(b.scheduledTime || b.scheduledAt || b.startsAt));
            if (!cancelled) setNextSession(sessions.length > 0 ? sessions[0] : null);
          } catch {}
        };
        pollNextSession();
        snapshotUnsubRef.current = setInterval(pollNextSession, 30_000);
      } catch (error) {
        console.error('Error loading dashboard data:', error);
        setIsLoading(false);
      }
    };
    init();
    return () => {
      cancelled = true;
      if (snapshotUnsubRef.current) clearInterval(snapshotUnsubRef.current);
    };
  }, []);

  useReloadOnReturn(() => loadDashboardData(true));

  const loadDashboardData = async (quiet = false) => {
    try {
      if (!quiet) setIsLoading(true);
      let client = getCachedClientData();
      if (!client) client = await fetchClientData();
      setClientData(client);
      const uid = await AsyncStorage.getItem('th.userId');
      let storedProfile = null;
      try {
        const profileStr = await AsyncStorage.getItem('userProfile');
        storedProfile = profileStr ? JSON.parse(profileStr) : null;
      } catch {
        storedProfile = null;
      }
      const authLoc = uid ? await fetchAuthLocationProfile(uid) : null;
      setLocationProfile(mergeLocationProfile(storedProfile, authLoc, client));
      setStoredProfile(storedProfile);
      setSessionName(
        storedProfile?.fullName || storedProfile?.name || storedProfile?.displayName || '',
      );
      // Prefer the therapist just resolved from the server; only fall back to the
      // device cache. The other order let a stale cache (or its absence) decide,
      // so a freshly-assigned therapist never appeared.
      const therapist = client?.therapist || getCachedTherapistData();
      setTherapistData(therapist || null);
      setPhotoFailed(false);

      const clientId = await AsyncStorage.getItem('th.clientId') || client?.id || await AsyncStorage.getItem('th.userId');
      if (!clientId) {
        setIsLoading(false);
        return;
      }

      let notes = [];
      try {
        const notesData = await api(`/api/v1/clinical-notes?clientId=${clientId}&visibleOnly=true`);
        notes = Array.isArray(notesData) ? notesData : [];
        setTherapyNotes(notes);
      } catch (e) {
        console.error('Error fetching therapy notes:', e);
      }

      const allCallsData = await api(`/api/v1/scheduled-calls?clientId=${clientId}`).catch(() => []);
      const allCalls = Array.isArray(allCallsData) ? allCallsData : [];
      setAllScheduledCalls(allCalls);
      const completedCount = allCalls.filter(c => (c.status || '').toLowerCase() === 'completed').length;
      const upcomingCount = allCalls.filter(c => (isBookedSession(c.status) || String(c.status || '').toLowerCase() === 'pending') && isStillToCome(c)).length;
      // Sessions COMPLETED, not notes written. Counting notes made this tile read 1
      // while the web dashboard read 0 for the same client — a therapist writing two
      // notes about one session is not two sessions.
      setSessionsCompleted(completedCount);
      setUpcomingCount(upcomingCount);

      // Treatment goals — the client home screen showed none at all.
      const goalsData = await api(`/api/v1/therapy-management/goals?clientId=${clientId}`).catch(() => []);
      const goals = Array.isArray(goalsData) ? goalsData : [];
      setClientGoals(goals);

      // One shared metric model with the web dashboard, so the two cannot drift.
      const moodRows = await api(`/api/v1/therapy-engagement/clients/${clientId}/moods`).catch(() => []);
      const metrics = buildProgressMetrics({
        moodEntries: Array.isArray(moodRows) ? moodRows : [],
        notes,
        goals,
        sessions: allCalls,
      });
      setProgressMetrics(metrics);
      setProgressScore(overallProgressScore(metrics));

      const datesSet = new Set();
      const now = new Date();
      const monthCounts = {};
      const currentYear = now.getFullYear();
      for (let m = 0; m <= now.getMonth() + 1; m++) {
        const d = new Date(currentYear, m, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthCounts[key] = { month: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }), completed: 0, new: 0 };
      }
      allCalls.forEach(call => {
        const t = call.scheduledTime?.toDate?.() || call.scheduledTime;
        if (t) {
          const d = new Date(t);
          // A cancelled session is not a day with a session: it reads as free, like the website.
          if (!['cancelled', 'canceled', 'declined', 'rejected'].includes((call.status || '').toLowerCase())) datesSet.add(localYmd(d));
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const status = (call.status || '').toLowerCase();
          if (monthCounts[key]) {
            if (status === 'completed') monthCounts[key].completed += 1;
            else if (status === 'scheduled' || status === 'pending' || status === 'confirmed') monthCounts[key].new += 1;
          }
        }
      });
      notes.forEach(note => {
        const d = note.sessionDate ? new Date(note.sessionDate) : null;
        if (d) datesSet.add(localYmd(d));
      });
      setScheduledDates(datesSet);
      setSessionsByMonth(
        Object.entries(monthCounts)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, v]) => v)
      );

      const moodTrend = notes
        .slice(-10)
        .map((n, i) => ({
          session: i + 1,
          mood: n.moodRating ?? 5,
          label: `S${i + 1}`,
        }));
      setMoodTrendData(moodTrend);

      const upcoming = allCalls
        .filter(s => isBookedSession(s.status))
        .map(s => ({ ...s, scheduledTime: s.scheduledTime?.toDate?.() || s.scheduledTime }))
        .filter(isStillToCome)
        .sort((a, b) => new Date(a.scheduledTime) - new Date(b.scheduledTime));
      setNextSession(upcoming.length > 0 ? upcoming[0] : null);

      await loadMoodDistribution(await resolveMoodClientId(client));
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('en-US', { 
      weekday: 'short', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const onRefresh = async () => {
    const token = await AsyncStorage.getItem('th.token');
    if (!token) { setRefreshing(false); return; }
    setRefreshing(true);
    await loadDashboardData();
    setRefreshing(false);
  };

  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const getCalendarDays = () => {
    const y = calendarMonth.getFullYear(), m = calendarMonth.getMonth();
    const first = new Date(y, m, 1);
    const start = new Date(first);
    start.setDate(start.getDate() - first.getDay());
    const days = [];
    for (let i = 0; i < 42; i++) {
      days.push(new Date(start));
      start.setDate(start.getDate() + 1);
    }
    return days;
  };
  const isScheduledDay = (date) => scheduledDates.has(localYmd(date));
  // Opens the Calendar screen's booking form on this day. `force` books even on a day that
  // already has a session (from the day's pop-up), instead of showing that day's sessions.
  const bookOnDay = (date, force = false) => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    if (date < startOfToday) {
      Alert.alert('Invalid date', 'You cannot schedule sessions in the past.');
      return;
    }
    const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    navigation.navigate('Schedule', { focusDate: ymd, book: force || undefined });
  };

  const isCurrentMonthDay = (date) => date.getMonth() === calendarMonth.getMonth();
  const isToday = (date) => {
    const t = new Date();
    return date.getDate() === t.getDate() && date.getMonth() === t.getMonth() && date.getFullYear() === t.getFullYear();
  };
  const getSessionsForDate = (dateStr) => {
    return allScheduledCalls.filter(call => {
      const t = call.scheduledTime?.toDate?.() || call.scheduledTime;
      return t && localYmd(new Date(t)) === dateStr;
    });
  };
  const formatTimeOnly = (timestamp) => {
    const d = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };

  // Once a day per person, and not if they already checked in on the website.
  const moodKey = async () => `lastMoodCheck.${await AsyncStorage.getItem('th.userId')}`;
  const markMoodChecked = async () => AsyncStorage.setItem(await moodKey(), new Date().toISOString());
  const checkMoodDue = async () => {
    // Wait for the next visit when another pop-up may be on screen.
    if (justSignedIn() || await AsyncStorage.getItem(POLICY_VERSION_KEY) !== POLICY_VERSION) return;
    const today = new Date().toDateString();
    const last = await AsyncStorage.getItem(await moodKey());
    if (last && new Date(last).toDateString() === today) return;
    const clientId = await AsyncStorage.getItem('th.clientId') || await AsyncStorage.getItem('th.userId');
    const rows = await api(`/api/v1/therapy-engagement/clients/${clientId}/moods`).catch(() => null);
    if (!rows) return;
    if ((Array.isArray(rows) ? rows : []).some((r) => r.createdAt && new Date(r.createdAt).toDateString() === today)) {
      await markMoodChecked();
      return;
    }
    setShowMoodModal(true);
  };
  useEffect(() => { checkMoodDue(); }, []);
  useReloadOnReturn(checkMoodDue);

  const handleMoodSubmit = async () => {
    if (!selectedMood) return;
    setSubmittingMood(true);
    try {
      const moodClientId = await resolveMoodClientId(clientData);
      const therapistId = clientData?.assignedTherapistId || clientData?.assignedTherapist || therapistData?.id || null;

      await api('/api/v1/therapy-engagement/clients/moods', {
        method: 'POST',
        body: {
          clientId: moodClientId,
          therapistId,
          moodScore: selectedMood.value,
          notes: `${selectedMood.label}: ${moodJournal}`,
        },
      });
      await markMoodChecked();
      setShowMoodModal(false);
      setMoodStep(0);
      setSelectedMood(null);
      setMoodJournal('');
      if (moodClientId) await loadMoodDistribution(moodClientId);
      Alert.alert('Mood Saved', 'Your mood check-in has been recorded.');
    } catch (err) {
      Alert.alert('Not saved', err?.message || 'Your mood could not be saved. Please try again.');
    } finally {
      setSubmittingMood(false);
    }
  };

  const loadMoodDistribution = async (clientId) => {
    try {
      const moodData = await api(`/api/v1/therapy-engagement/clients/${clientId}/moods`);
      const moodList = Array.isArray(moodData) ? moodData : [];
      // Keep the raw rows too — the progress metrics need the 1-10 readings, not
      // just the chart's per-label counts.
      setMoodEntries(moodList);
      const counts = {};
      moodList.forEach(d => {
        const label = (d.notes || '').split(':')[0] || 'Unknown';
        counts[label] = (counts[label] || 0) + 1;
      });
      const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
      const dist = Object.entries(counts).map(([label, count], i) => ({
        name: label,
        population: count,
        color: colors[i % colors.length],
        legendFontColor: '#374151',
        legendFontSize: 12,
      }));
      setMoodDistribution(dist);
    } catch (e) {
      console.error('Mood distribution load error:', e);
    }
  };

  const handleCrisisCall = (hotline) => {
    if (hotline.sms) {
      Linking.openURL(`sms:${hotline.sms}${hotline.body ? `?body=${hotline.body}` : ''}`);
    } else {
      Linking.openURL(`tel:${hotline.tel}`);
    }
  };

  const quickActions = [
    { icon: 'message-processing', label: 'Messages', screen: 'Messages', color: '#3a9a50' },
    { icon: 'video', label: 'Video Call', screen: 'Video', color: '#2f6df0' },
    { icon: 'calendar-plus', label: 'Book Session', screen: 'Schedule', color: '#7a3fd0' },
    { icon: 'book-open-variant', label: 'Resources', screen: 'Resources', color: '#ee8322' },
  ];

  // Calendar, progress, goals and charts open under their own row.
  const toggle = (key) => setOpenPanel((k) => (k === key ? null : key));
  const showProgress = () => {
    setOpenPanel('progress');
    scrollRef.current?.scrollTo({ y: Math.max(0, progressY.current - 16), animated: true });
  };

  if (isLoading) {
    return (
      <View style={[styles.page, styles.centerContent]}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Loading dashboard...</Text>
      </View>
    );
  }


  const firstName = String(clientData?.name || clientData?.fullName || sessionName || '').trim().split(/\s+/)[0];
  const photo = avatarOf(clientData, storedProfile);
  const role = [therapistData?.title, therapistData?.specialization, therapistData?.specialty]
    .find((v) => typeof v === 'string' && v.trim()) || 'Therapist';
  const recentMonths = sessionsByMonth.slice(-4);
  // Only ratings somebody recorded; nothing is filled in for the gaps.
  const ratings = therapyNotes.map((n) => Number(n.moodRating)).filter((n) => n >= 1 && n <= 10).slice(-10);
  const ratingAvg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
  const moodLine = [...moodEntries]
    .sort((a, b) => new Date(a.createdAt || a.created_at || 0) - new Date(b.createdAt || b.created_at || 0))
    .map((m) => Number(m.moodScore ?? m.mood_score)).filter((n) => n >= 1).slice(-6);
  const homeLoc = pickLocation(locationProfile || clientData || {});

  return (
    <LinearGradient colors={['#f3f8f6', '#f5f7fa', '#eef6f1', '#cdeed8']} locations={[0, 0.35, 0.75, 1]} style={styles.page}>
    <ScrollView
      ref={scrollRef}
      showsVerticalScrollIndicator={false}
      style={styles.container}
      contentContainerStyle={[styles.contentContainer, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 100 }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.menuBtn} onPress={() => navigation.openDrawer?.()} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel="Open menu" hitSlop={6}>
          <Ionicons name="menu" size={30} color={GREEN_DARK} />
        </TouchableOpacity>
        <NessaHubHeartLogo width={Math.min(190, width - 196)} tagline={false} />
        <View style={styles.topRight}>
          <View style={styles.bell}><NotificationBellButton screen="Notifications" tint={GREEN_DARK} /></View>
          <TouchableOpacity onPress={() => navigation.navigate('Settings')} activeOpacity={0.85}
            accessibilityRole="button" accessibilityLabel="Your profile and settings">
            {photo
              ? <Image source={{ uri: photo }} style={styles.me} />
              : <View style={[styles.me, styles.avatarEmpty]}><Text style={styles.avatarText}>{(firstName || 'C').charAt(0).toUpperCase()}</Text></View>}
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.hero}>
        {/* Pinned to the right so the head and leaves are never cropped. */}
        <Image source={require('../../../assets/therapy-home-banner.jpg')} style={styles.heroArt} accessible={false} />
        <View style={styles.heroText}>
          <Text style={styles.hello} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            Hello{firstName && firstName !== 'Client' ? `, ${firstName}` : ''}! 👋
          </Text>
          <View style={styles.heroDateRow}>
            <MaterialCommunityIcons name="calendar-month" size={19} color="#3a9a50" />
            <Text style={styles.heroDate}>
              {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
            </Text>
          </View>
          <LinearGradient colors={['#3a9a50', '#3a9a50', 'rgba(58,154,80,0)']} locations={[0, 0.42, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.heroLine} />
          <Text style={styles.heroNote} maxFontSizeMultiplier={1.15}>
            You’re doing great. Keep{'\n'}prioritizing your mental health. <Ionicons name="heart-outline" size={15} color="#3a9a50" />
          </Text>
        </View>
      </View>

      {/* A transfer to another therapist waiting for this client's consent. */}
      <TransferConsentCard kind="THERAPY" />
      {featureOn(features, 'intakeForms') ? <MyIntakeFormsMobile /> : null}
      {featureOn(features, 'scoredMeasures') ? <MyQuestionnairesMobile /> : null}

      <View style={styles.row}>
        {[
          { icon: 'calendar-month', color: '#2f6df0', wash: 'rgba(47,109,240,0.07)', value: sessionsCompleted, label: 'Sessions', go: () => navigation.navigate('Schedule') },
          { icon: 'finance', color: '#7a3fd0', wash: 'rgba(122,63,208,0.07)', value: progressScore == null ? '—' : `${progressScore}%`, label: 'Progress', go: showProgress },
          { icon: 'clock-outline', color: '#ee7a1a', wash: 'rgba(238,122,26,0.08)', value: upcomingCount, label: upcomingCount === 1 ? 'New Schedule' : 'New Schedules', go: () => navigation.navigate('Schedule') },
        ].map((x) => (
          <TouchableOpacity key={x.icon} style={[styles.card, styles.stat]} onPress={x.go} activeOpacity={0.85}
            accessibilityRole="button" accessibilityLabel={`${x.label}: ${x.value}`}>
            <LinearGradient colors={['rgba(255,255,255,0)', x.wash]} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <MaterialCommunityIcons name={x.icon} size={34} color={x.color} />
            <Text style={styles.statNumber}>{x.value}</Text>
            <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit>{x.label}</Text>
            <View style={styles.statGo}><Ionicons name="chevron-forward" size={13} color={GREEN} /></View>
          </TouchableOpacity>
        ))}
      </View>

      {/* The therapist, or a way to find one; then place, mood and crisis help. */}
      <View style={[styles.card, styles.careRow]}>
        <TouchableOpacity style={styles.careWho} onPress={() => navigation.navigate(therapistData ? 'Messages' : 'MatchTherapist')} activeOpacity={0.8}
          accessibilityRole="button" accessibilityLabel={therapistData ? `Message your therapist, ${therapistData.name || ''}` : 'Find a therapist'}>
          {therapistData?.photoURL && !photoFailed
            ? <Image source={{ uri: resolveFileUrl(therapistData.photoURL) }} style={styles.careAvatar} onError={() => setPhotoFailed(true)} />
            : (
              <View style={[styles.careAvatar, styles.avatarEmpty]}>
                {therapistData ? <Text style={styles.avatarText}>{(therapistData.name || 'T').replace(/^dr\.?\s+/i, '').charAt(0).toUpperCase()}</Text> : <Ionicons name="search" size={19} color={GREEN} />}
              </View>
            )}
          <View style={{ flex: 1 }}>
            <Text style={styles.careName} numberOfLines={2}>{therapistData ? therapistData.name || 'Your therapist' : 'Find a therapist'}</Text>
            <Text style={styles.careRole} numberOfLines={1}>{therapistData ? role : 'None yet'}</Text>
            {therapistData ? <ClinicianStatusBadge status={therapistData} /> : null}
          </View>
        </TouchableOpacity>
        {[
          { icon: 'map-marker', color: '#3a9a50', label: homeLoc.city || homeLoc.area || homeLoc.country || 'Location', a11y: 'Update your location', go: () => navigation.navigate('Settings') },
          { icon: 'emoticon-happy-outline', color: GREEN, label: 'Log Mood', a11y: 'Log how you feel', go: () => setShowMoodModal(true) },
          { icon: 'lifebuoy', color: '#dc2626', label: 'Get Help', a11y: 'In crisis? Tap for immediate help', go: () => setShowEmergencyModal(true) },
        ].map((x) => (
          <TouchableOpacity key={x.icon} style={styles.careItem} onPress={x.go} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={x.a11y}>
            <MaterialCommunityIcons name={x.icon} size={29} color={x.color} />
            <Text style={styles.careItemText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{x.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.headingRow}>
        <Text style={styles.heading}>Quick Actions</Text>
        <TouchableOpacity style={styles.seeAll} onPress={() => navigation.openDrawer?.()} accessibilityRole="button" accessibilityLabel="See all pages">
          <Text style={styles.seeAllText}>See All</Text>
          <Ionicons name="chevron-forward" size={16} color={GREEN} />
        </TouchableOpacity>
      </View>
      <View style={styles.row}>
        {quickActions.map((x) => (
          <TouchableOpacity key={x.label} style={[styles.card, styles.action]} onPress={() => navigation.navigate(x.screen)} activeOpacity={0.85} accessibilityRole="button">
            <MaterialCommunityIcons name={x.icon} size={36} color={x.color} />
            <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{x.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.card}>
        <TouchableOpacity style={styles.rowHead} onPress={() => toggle('calendar')} activeOpacity={0.8}
          accessibilityRole="button" accessibilityState={{ expanded: openPanel === 'calendar' }} accessibilityLabel="My Sessions Calendar">
          <View style={styles.rowBlob} pointerEvents="none" />
          <MaterialCommunityIcons name="calendar-month" size={32} color="#3a9a50" />
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>My Sessions Calendar</Text>
            <Text style={styles.rowSub}>View your upcoming and past sessions</Text>
          </View>
          <CalendarArt width={84} />
          <Ionicons name={openPanel === 'calendar' ? 'chevron-down' : 'chevron-forward'} size={20} color={GREEN} />
        </TouchableOpacity>
        {openPanel === 'calendar' ? (
          <View style={styles.panel}>
        <View style={styles.calendarCard}>
          <View style={styles.monthNav}>
            <TouchableOpacity onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1))}>
              <Ionicons name="chevron-back" size={24} color={Colors.text} />
            </TouchableOpacity>
            <Text style={styles.monthTitle}>{calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
            <TouchableOpacity onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))}>
              <Ionicons name="chevron-forward" size={24} color={Colors.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.weekdayRow}>
            {weekDays.map(day => (
              <Text key={day} style={styles.weekdayLabel}>{day}</Text>
            ))}
          </View>
          <View style={styles.calendarGrid}>
            {getCalendarDays().map((day, i) => {
              const dateStr = localYmd(day);
              const scheduled = isScheduledDay(day);
              const dayContent = (
                <>
                  <Text style={[
                    styles.calendarDayNum,
                    !isCurrentMonthDay(day) && styles.calendarDayNumOther,
                    scheduled && styles.calendarDayNumScheduled,
                  ]}>
                    {day.getDate()}
                  </Text>
                  {scheduled && <Ionicons name="checkmark" size={12} color="#fff" style={styles.calendarTick} />}
                </>
              );
              const dayStyle = [
                styles.calendarDay,
                !isCurrentMonthDay(day) && styles.calendarDayOther,
                isToday(day) && styles.calendarDayToday,
                scheduled && styles.calendarDayScheduled,
              ];
              // A day with a session shows it; a free day from today on opens booking on that
              // date — as on the therapist home.
              return (
                <TouchableOpacity
                  key={i}
                  style={dayStyle}
                  onPress={() => (scheduled ? setSelectedDateForModal(dateStr) : bookOnDay(day))}
                  activeOpacity={0.7}
                >
                  {dayContent}
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.calendarLegend}>✓ = day with a session (tap for details) · tap a free day to book</Text>
        </View>
          </View>
        ) : null}
      </View>

      <View style={styles.card} onLayout={(e) => { progressY.current = e.nativeEvent.layout.y; }}>
        <TouchableOpacity style={styles.rowHead} onPress={() => toggle('progress')} activeOpacity={0.8}
          accessibilityRole="button" accessibilityState={{ expanded: openPanel === 'progress' }} accessibilityLabel="Your Progress">
          <View style={styles.rowBlob} pointerEvents="none" />
          <MaterialCommunityIcons name="finance" size={34} color="#2f8a7a" />
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Your Progress</Text>
            <Text style={styles.rowSub}>Track your mental wellness journey</Text>
          </View>
          <View style={styles.ringWrap}>
            <Ring size={54} stroke={6} value={(progressScore || 0) / 100} />
            <Text style={styles.ringText}>{progressScore == null ? '—' : `${progressScore}%`}</Text>
          </View>
          <Ionicons name={openPanel === 'progress' ? 'chevron-down' : 'chevron-forward'} size={20} color={GREEN} />
        </TouchableOpacity>
        {openPanel === 'progress' ? (
          <View style={styles.panel}>
        <View style={styles.metricGrid}>
          {progressMetrics.map((m) => {
            const hasValue = typeof m.value === 'number';
            const tint = METRIC_TINTS[m.key] || METRIC_TINTS.default;
            return (
              <View key={m.key} style={[styles.metricCard, styles.chartPanel]}>
                <View style={styles.metricHeader}>
                  <View style={[styles.metricDot, { backgroundColor: tint }]} />
                  <Text style={styles.metricLabel}>{m.label}</Text>
                  <Text style={[styles.metricValue, { color: hasValue ? tint : '#44474f' }]}>
                    {hasValue ? `${m.value}%` : '—'}
                  </Text>
                </View>
                <View style={styles.progressBarTrack}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${hasValue ? m.value : 0}%`, backgroundColor: tint },
                    ]}
                  />
                </View>
                <Text style={styles.metricDetail}>{m.detail}</Text>
              </View>
            );
          })}
        </View>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <TouchableOpacity style={styles.rowHead} onPress={() => toggle('goals')} activeOpacity={0.8}
          accessibilityRole="button" accessibilityState={{ expanded: openPanel === 'goals' }} accessibilityLabel="Your Goals">
          <View style={styles.rowBlob} pointerEvents="none" />
          <MaterialCommunityIcons name="bullseye-arrow" size={34} color="#7a3fd0" />
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Your Goals</Text>
            <Text style={styles.rowSub}>Achieve your wellness goals</Text>
          </View>
          <TrophyArt width={76} />
          <Ionicons name={openPanel === 'goals' ? 'chevron-down' : 'chevron-forward'} size={20} color={GREEN} />
        </TouchableOpacity>
        {openPanel === 'goals' ? (
          <View style={styles.panel}>
        {clientGoals.length === 0 ? (
          <Text style={styles.emptyHint}>Your therapist has not set any goals yet.</Text>
        ) : (
          clientGoals.map((g) => {
            const done = String(g.status || '').toLowerCase() === 'completed' || Number(g.progress) >= 100;
            return (
              <View key={g.id} style={styles.goalRow}>
                <Ionicons
                  name={done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={done ? GREEN : '#cbd5e1'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.goalRowTitle, done && styles.goalRowTitleDone]}>
                    {g.title || g.goalTitle}
                  </Text>
                  {g.description ? <Text style={styles.goalRowDesc}>{g.description}</Text> : null}
                  {g.targetDate ? <Text style={styles.goalRowMeta}>Target {g.targetDate}</Text> : null}
                </View>
                <Text style={styles.goalRowPct}>{Number(g.progress) || 0}%</Text>
              </View>
            );
          })
        )}
          </View>
        ) : null}
      </View>

      <View style={[styles.card, styles.upcoming]}>
        <LinearGradient colors={['#d9f3dc', '#bfe9c6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <TouchableOpacity style={styles.upcomingMain} onPress={() => navigation.navigate('Schedule')} activeOpacity={0.8} accessibilityRole="button">
          <MaterialCommunityIcons name="video" size={40} color="#3a9a50" />
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Upcoming Session</Text>
            <Text style={styles.upcomingWhen}>{nextSession ? formatDate(nextSession.scheduledTime) : 'Nothing booked yet'}</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity style={styles.join} onPress={() => navigation.navigate(nextSession ? 'Video' : 'Schedule')} activeOpacity={0.85} accessibilityRole="button">
          <Ionicons name={nextSession ? 'play' : 'add'} size={18} color="#fff" />
          <Text style={styles.joinText}>{nextSession ? 'Join' : 'Book'}</Text>
        </TouchableOpacity>
      </View>

      {/* Until their phone is verified (only while SMS is set up). */}
      <PhoneVerifyBannerMobile />
      <ClaimConfirmationsMobile />
      {/* Medication reminders set in My Care, with today's doses. */}
      <TodaysMedsCardMobile navigation={navigation} careRoute="TherapyCare" accent={GREEN} />

      {/* Psychiatry: shortcuts copied from MedicalHomeScreen's quick actions. */}
      {isPsychiatry ? (
        <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 12 }}>
          {[
            { icon: 'medkit-outline', label: 'Prescriptions', onPress: () => navigation.navigate('MedicalPrescriptions') },
            { icon: 'medical-outline', label: 'E-Pharmacy', onPress: () => navigation.getParent()?.navigate('EPharmacy') },
            { icon: 'time-outline', label: 'Timeline', onPress: () => navigation.navigate('MedicalTimeline') },
          ].map(a => (
            <TouchableOpacity key={a.label} onPress={a.onPress} activeOpacity={0.85}
              style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(47,125,67,0.28)' }}>
              <Ionicons name={a.icon} size={20} color={GREEN} />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: GREEN }}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {clientData?.coupleId ? (
        <TouchableOpacity
          style={styles.coupleBanner}
          onPress={() => navigation.navigate('CoupleDashboard', { coupleId: clientData.coupleId })}
        >
          <Ionicons name="people" size={20} color={GREEN_DARK} />
          <Text style={styles.coupleBannerText}>Couple therapy hub — shared status & therapist</Text>
          <Ionicons name="chevron-forward" size={18} color={GREEN_DARK} />
        </TouchableOpacity>
      ) : null}

      {/* Three small charts; a tap opens the full ones underneath. */}
      <TouchableOpacity style={[styles.card, styles.charts]} onPress={() => toggle('charts')} activeOpacity={0.85}
        accessibilityRole="button" accessibilityState={{ expanded: openPanel === 'charts' }} accessibilityLabel="Your charts">
        <View style={styles.chartCol}>
          <Text style={styles.chartTitle} numberOfLines={1} adjustsFontSizeToFit>Sessions per Month</Text>
          <View style={styles.chartBody}>
            {recentMonths.some((m) => m.completed + m.new > 0)
              ? <MiniBars values={recentMonths.map((m) => m.completed + m.new)} />
              : <Text style={styles.noData}>No data yet</Text>}
          </View>
        </View>
        <View style={[styles.chartCol, styles.chartColLine]}>
          <Text style={styles.chartTitle} numberOfLines={1} adjustsFontSizeToFit>Session Mood Rating</Text>
          <View style={styles.chartBody}>
            {ratingAvg == null ? <Text style={styles.noData}>No data yet</Text> : (
              <View style={styles.ringWrap}>
                <Ring size={62} stroke={6} value={ratingAvg / 10} />
                <Text style={styles.ringText}>{ratingAvg.toFixed(1)}<Text style={{ fontSize: 10 }}>/10</Text></Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.chartCol}>
          <Text style={styles.chartTitle} numberOfLines={1}>Daily Mood</Text>
          <View style={styles.chartBody}>
            {moodLine.length ? <MiniLine values={moodLine} /> : <Text style={styles.noData}>No data yet</Text>}
          </View>
        </View>
      </TouchableOpacity>
      {openPanel === 'charts' ? (
        <View>
      {/* Charts */}
      {sessionsByMonth.length > 0 && (() => {
        const groupedLabels = recentMonths.flatMap(m => [m.month, '']);
        const groupedData = recentMonths.flatMap(m => [m.completed, m.new]);
        const groupedColors = groupedData.map((_, i) => (opacity = 1) => (i % 2 === 0 ? GREEN : AMBER));
        return (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sessions per month</Text>
            <View style={[styles.chartCard, styles.chartPanel]}>
              <BarChart
                data={{
                  labels: groupedLabels,
                  datasets: [{ data: groupedData, colors: groupedColors }],
                }}
                width={width - 64}
                height={200}
                chartConfig={{ ...chartConfig, barPercentage: 0.5 }}
                style={styles.chart}
                fromZero
                showBarTops={false}
                yAxisLabel=""
                yAxisSuffix=""
                withCustomBarColorFromData
              />
              <View style={styles.chartLegend}>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: GREEN }]} />
                  <Text style={styles.chartLegendText}>Completed</Text>
                </View>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: AMBER }]} />
                  <Text style={styles.chartLegendText}>New (scheduled/pending)</Text>
                </View>
              </View>
            </View>
          </View>
        );
      })()}
      {moodTrendData.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Session mood rating (last 10)</Text>
          <View style={[styles.chartCard, styles.chartPanel]}>
            <LineChart
              data={{
                labels: moodTrendData.map(d => d.label),
                datasets: [{ data: moodTrendData.map(d => d.mood) }],
              }}
              width={width - 64}
              height={200}
              chartConfig={{ ...chartConfig, color: () => GREEN }}
              style={styles.chart}
              fromZero
              yAxisSuffix="/10"
              bezier
            />
          </View>
        </View>
      )}

      {/* Daily Mood Distribution Pie Chart */}
      {moodDistribution.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Daily Mood Distribution</Text>
          <View style={[styles.chartCard, styles.chartPanel]}>
            <PieChart
              data={moodDistribution}
              width={width - 64}
              height={200}
              chartConfig={chartConfig}
              accessor="population"
              backgroundColor="transparent"
              paddingLeft="10"
              center={[0, 0]}
              absolute={false}
            />
          </View>
        </View>
      )}

        </View>
      ) : null}

      <WeatherCardMobile strip profile={locationProfile || clientData} />
    </ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: 'rgba(243,248,246,0.94)' }} />

      <Modal
        visible={!!selectedDateForModal}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedDateForModal(null)}
      >
        <TouchableOpacity
          style={styles.dateModalOverlay}
          activeOpacity={1}
          onPress={() => setSelectedDateForModal(null)}
        >
          <TouchableOpacity style={styles.dateModalContent} activeOpacity={1} onPress={() => {}}>
            <Text style={styles.dateModalTitle}>
              {selectedDateForModal
                ? new Date(selectedDateForModal + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                : ''}
            </Text>
            {selectedDateForModal && getSessionsForDate(selectedDateForModal).length > 0 ? (
              getSessionsForDate(selectedDateForModal).map((session, idx) => (
                <View key={session.id || idx} style={styles.dateModalSession}>
                  <Text style={styles.dateModalTime}>{formatTimeOnly(session.scheduledTime)}</Text>
                  <Text style={styles.dateModalMeta}>
                    {session.duration ? `${session.duration} min` : ''} • {session.status || 'scheduled'}
                  </Text>
                  {session.therapistName && (
                    <Text style={styles.dateModalTherapist}>Therapist: {session.therapistName}</Text>
                  )}
                  {session.notes ? (
                    <Text style={styles.dateModalNotes} numberOfLines={3}>{session.notes}</Text>
                  ) : null}
                </View>
              ))
            ) : (
              <Text style={styles.dateModalEmpty}>No session details for this date.</Text>
            )}
            {selectedDateForModal && selectedDateForModal >= localYmd(new Date()) ? (
              <TouchableOpacity
                style={styles.dateModalBook}
                onPress={() => {
                  const d = new Date(selectedDateForModal + 'T12:00:00');
                  setSelectedDateForModal(null);
                  bookOnDay(d, true);
                }}
              >
                <Ionicons name="add-circle-outline" size={18} color="#fff" />
                <Text style={styles.dateModalBookText}>Book a session on this day</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.dateModalClose}
              onPress={() => setSelectedDateForModal(null)}
            >
              <Text style={styles.dateModalCloseText}>Close</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Emergency Modal */}
      <Modal visible={showEmergencyModal} transparent animationType="slide" onRequestClose={() => setShowEmergencyModal(false)}>
        <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.emergencyModal}>
            <View style={styles.emergencyModalHeader}>
              <Ionicons name="warning" size={28} color="#dc2626" />
              <Text style={styles.emergencyModalTitle}>Crisis & Emergency Support</Text>
              <TouchableOpacity onPress={() => setShowEmergencyModal(false)}>
                <Ionicons name="close" size={24} color="#44474f" />
              </TouchableOpacity>
            </View>
            <Text style={styles.emergencyModalSubtitle}>You are not alone. Reach out now:</Text>
            {CRISIS_HOTLINES.map((h, i) => (
              <TouchableOpacity key={i} style={styles.hotlineRow} onPress={() => handleCrisisCall(h)}>
                <View style={styles.hotlineIcon}>
                  <Ionicons name={h.icon} size={22} color="#dc2626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.hotlineName}>{h.name}</Text>
                  <Text style={styles.hotlineDesc}>{h.desc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#9ca3af" />
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.messageTherapistBtn} onPress={() => { setShowEmergencyModal(false); navigation.navigate('Messages'); }}>
              <Ionicons name="chatbubbles-outline" size={18} color="#fff" />
              <Text style={styles.messageTherapistText}>Message My Therapist</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Mood Check-in Modal */}
      <Modal visible={showMoodModal} transparent animationType="slide" onRequestClose={() => setShowMoodModal(false)}>
        <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.moodModal}>
            <Text style={styles.moodModalTitle}>Daily Mood Check-in</Text>
            <Text style={styles.moodModalSubtitle}>How are you feeling today?</Text>
            {moodStep === 0 ? (
              <>
                <View style={styles.moodGrid}>
                  {MOOD_OPTIONS.map((m, i) => (
                    <TouchableOpacity
                      key={i}
                      style={[styles.moodOption, selectedMood?.label === m.label && styles.moodOptionSelected]}
                      onPress={() => setSelectedMood(m)}
                    >
                      <Text style={styles.moodEmoji}>{m.emoji}</Text>
                      <Text style={styles.moodLabel}>{m.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.moodModalFooter}>
                  <TouchableOpacity style={styles.moodSkipBtn} onPress={async () => { await markMoodChecked(); setShowMoodModal(false); }}>
                    <Text style={styles.moodSkipText}>Skip</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.moodNextBtn, !selectedMood && styles.moodNextBtnDisabled]} onPress={() => selectedMood && setMoodStep(1)}>
                    <Text style={styles.moodNextText}>Next</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.moodJournalLabel}>Anything on your mind? (optional)</Text>
                <TextInput
                  style={styles.moodJournalInput}
                  multiline
                  numberOfLines={4}
                  placeholder="Write your thoughts..."
                  value={moodJournal}
                  onChangeText={setMoodJournal}
                  textAlignVertical="top"
                />
                <View style={styles.moodModalFooter}>
                  <TouchableOpacity style={styles.moodSkipBtn} onPress={() => setMoodStep(0)}>
                    <Text style={styles.moodSkipText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.moodNextBtn} onPress={handleMoodSubmit} disabled={submittingMood}>
                    {submittingMood ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.moodNextText}>Submit</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AiAssistantFab careService="therapy" wakeWord brand />
    </LinearGradient>
  );
};

/**
 * One colour per progress metric.
 *
 * Every bar used to be the same violet, so four different measurements looked
 * like one repeated. Each value clears 4.5:1 on a glass card, so it can carry
 * its own percentage as text rather than only tinting the bar.
 */
const METRIC_TINTS = { default: GREEN };

const INK = '#14243a';
const styles = StyleSheet.create({
  page: { flex: 1 },
  contentContainer: { paddingHorizontal: 12, gap: 11 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  menuBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 4 },
  bell: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff',
    boxShadow: '0px 3px 10px rgba(23,64,42,0.14)',
  },
  me: { width: 48, height: 48, borderRadius: 24, borderWidth: 2.5, borderColor: '#ffffff' },
  avatarEmpty: { backgroundColor: GREEN_PALE, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: GREEN, fontWeight: '800', fontSize: 18 },
  // Frosted white card with a bright edge.
  card: {
    borderRadius: 22, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1.5, borderColor: '#ffffff',
    boxShadow: '0px 4px 14px rgba(23,64,42,0.10)',
  },
  row: { flexDirection: 'row', gap: 9 },
  hero: {
    height: 156, borderRadius: 24, overflow: 'hidden', backgroundColor: '#e2f8ec', borderWidth: 1.5, borderColor: '#ffffff',
    boxShadow: '0px 5px 16px rgba(23,64,42,0.12)',
  },
  heroArt: { position: 'absolute', right: 0, top: 0, height: 156, width: Math.round((156 * 1968) / 606) },
  heroText: { flex: 1, justifyContent: 'center', paddingLeft: 16, width: '68%' },
  hello: { fontSize: 25, fontWeight: '800', letterSpacing: -0.4, color: GREEN_DARK },
  heroDateRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5 },
  heroDate: { fontSize: 14.5, fontWeight: '600', color: '#25483a' },
  heroLine: { height: 3, width: 84, borderRadius: 2, marginVertical: 10 },
  heroNote: { fontSize: 13, lineHeight: 18.5, fontWeight: '500', color: '#25483a' },
  stat: { flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 11, paddingHorizontal: 6 },
  statNumber: { fontSize: 21, fontWeight: '800', color: INK, marginTop: 2 },
  statLabel: { fontSize: 12.5, fontWeight: '600', color: INK, maxWidth: '100%' },
  statGo: {
    position: 'absolute', right: 7, bottom: 32, width: 22, height: 22, borderRadius: 11, backgroundColor: '#ffffff',
    alignItems: 'center', justifyContent: 'center', boxShadow: '0px 1px 5px rgba(23,64,42,0.16)',
  },
  careRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingLeft: 10 },
  careWho: { flex: 2.1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingRight: 6 },
  careAvatar: { width: 44, height: 44, borderRadius: 22 },
  careName: { fontSize: 13, fontWeight: '800', color: INK },
  careRole: { fontSize: 11.5, color: '#3f5166', marginTop: 1 },
  careItem: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 4, borderLeftWidth: 1, borderLeftColor: '#d3ddd8' },
  careItemText: { fontSize: 12, fontWeight: '600', color: INK },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: 4 },
  heading: { fontSize: 19, fontWeight: '800', color: GREEN_DARK },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 4 },
  seeAllText: { fontSize: 14, fontWeight: '700', color: GREEN },
  action: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 11, paddingHorizontal: 4 },
  actionText: { fontSize: 12.5, fontWeight: '600', color: INK },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 70, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6 },
  rowBlob: { position: 'absolute', right: -10, top: 8, width: 190, height: 130, borderTopLeftRadius: 100, backgroundColor: 'rgba(120,205,150,0.16)' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: INK },
  rowSub: { fontSize: 11.5, lineHeight: 15, color: '#3f5166', marginTop: 2 },
  panel: { paddingHorizontal: 12, paddingBottom: 14, paddingTop: 4 },
  ringWrap: { alignItems: 'center', justifyContent: 'center' },
  ringText: { position: 'absolute', fontSize: 13.5, fontWeight: '800', color: INK },
  upcoming: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14, gap: 8 },
  upcomingMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  upcomingWhen: { fontSize: 13, fontWeight: '600', color: '#25483a', marginTop: 2 },
  join: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: GREEN,
    boxShadow: '0px 3px 10px rgba(23,64,42,0.25)',
  },
  joinText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  charts: { flexDirection: 'row', paddingVertical: 12 },
  chartCol: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  chartColLine: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#d3ddd8' },
  chartTitle: { fontSize: 11.5, fontWeight: '700', color: INK },
  chartBody: { height: 66, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  noData: { fontSize: 11.5, color: '#4a5a6c' },
  chartPanel: { backgroundColor: '#ffffff', overflow: 'hidden', borderWidth: 1, borderColor: '#e1ebe5' },
  chartCard: { borderRadius: 16, padding: 10, alignItems: 'center' },
  calendarCard: { paddingTop: 4 },
  metricDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  metricCard: {
    borderRadius: 18,
    padding: 16,
  },
  metricGrid: {
    gap: 12,
  },
  // Plain smoke white page; the cards are solid white with a fine border so
  // they still stand out from it.
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: Colors.textSecondary,
    fontSize: 14,
  },
  // Its own row under the greeting rather than an unlabelled icon button —
  // a smiley in the corner gave no clue what tapping it would do.
  headerMoodCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#e7f8ee',
    borderWidth: 1,
    borderColor: '#7cc9a1',
  },
  // #3f6b4c, not Colors.primary: the brand green measures 4.14:1 on this
  // pill, under the 4.5:1 floor for text this size. This is 5.23:1.
  headerMoodCtaText: { fontSize: 12.5, fontWeight: '700', color: '#1f5f3d' },
  // ── Therapist · location · mood · crisis, one row ──
  // A soft halo around a solid gradient disc: visible on the pale glass ground.
  actionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
    minHeight: 52,
  },

  // ── Location + weather, one card ──
  metaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginBottom: 16,
    overflow: 'hidden',
  },
  // flex on the halves, not the row, so the divider keeps its 1px.
  metaCardLeft: { flex: 1.35, minWidth: 0 },
  metaCardRight: { flex: 1, minWidth: 0 },
  metaDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginVertical: 12,
    backgroundColor: 'rgba(15,20,36,0.09)',
  },
  therapistCard: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  findTherapistCard: {
    flexDirection: 'row',
    backgroundColor: '#eef8f0',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#9fd0ac',
  },
  therapistInfo: {
    marginLeft: 16,
    flex: 1,
  },
  therapistLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  therapistName: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.text,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: Colors.text,
    marginBottom: 16,
  },
  metricRow: { marginBottom: 14 },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  metricLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#101010',
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  metricDetail: {
    marginTop: 8,
    fontSize: 12,
    color: '#44474f',
  },
  goalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  goalRowTitle: { fontSize: 14, fontWeight: '600', color: '#0d0d0d' },
  goalRowTitleDone: { textDecorationLine: 'line-through', color: '#3d3d3d' },
  goalRowDesc: { fontSize: 12, color: '#0d0d0d', marginTop: 2 },
  goalRowMeta: { fontSize: 11, color: '#3d3d3d', marginTop: 2 },
  goalRowPct: { fontSize: 12, fontWeight: '700', color: GREEN },
  emptyHint: { fontSize: 13, color: '#3d3d3d' },
  progressBarWrap: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
  },
  progressBarTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(16,16,16,0.09)',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: 8,
    borderRadius: 999,
  },
  progressBarLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 8,
  },
  monthNav: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.text,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekdayLabel: {
    width: '14.28%',
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarDay: {
    width: '14.28%',
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  calendarDayOther: {
    opacity: 0.4,
  },
  calendarDayToday: {
    backgroundColor: `${Colors.primary}20`,
  },
  calendarDayScheduled: {
    backgroundColor: Colors.primary,
  },
  calendarDayNum: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
  },
  calendarDayNumOther: {
    color: Colors.textSecondary,
  },
  calendarDayNumScheduled: {
    color: '#ffffff',
  },
  calendarTick: {
    position: 'absolute',
    bottom: 2,
  },
  calendarLegend: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 12,
    textAlign: 'center',
  },
  dateModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dateModalContent: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 340,
  },
  dateModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 16,
    textAlign: 'center',
  },
  dateModalSession: {
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  dateModalTime: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  },
  dateModalMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  dateModalTherapist: {
    fontSize: 13,
    color: Colors.text,
    marginTop: 4,
  },
  dateModalNotes: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 6,
    fontStyle: 'italic',
  },
  dateModalEmpty: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  dateModalBook: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.primary, borderRadius: 12, paddingVertical: 12, marginTop: 14,
  },
  dateModalBookText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  dateModalClose: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  dateModalCloseText: {
    color: Colors.surface,
    fontSize: 16,
    fontWeight: '600',
  },
  chart: {
    marginVertical: 8,
    borderRadius: 12,
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 12,
  },
  chartLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chartLegendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  chartLegendText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  // Emergency banner
  coupleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#eef8f0',
    borderWidth: 1,
    borderColor: '#9fd0ac',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  coupleBannerText: { flex: 1, color: GREEN_DARK, fontWeight: '600', fontSize: 14 },
  emergencyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff1f2',
    borderWidth: 1,
    borderColor: '#fca5a5',
    borderLeftWidth: 4,
    borderLeftColor: '#dc2626',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  emergencyBannerText: {
    flex: 1,
    color: '#991b1b',
    fontWeight: '600',
    fontSize: 14,
  },
  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(16,16,16,0.55)',
    justifyContent: 'flex-end',
  },
  emergencyModal: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 36,
  },
  emergencyModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  emergencyModalTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#0d0d0d',
  },
  emergencyModalSubtitle: {
    color: '#0d0d0d',
    fontSize: 14,
    marginBottom: 16,
  },
  hotlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  hotlineIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff1f2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  hotlineName: {
    fontWeight: '600',
    color: '#0d0d0d',
    fontSize: 14,
  },
  hotlineDesc: {
    color: '#0d0d0d',
    fontSize: 12,
    marginTop: 2,
  },
  messageTherapistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 999,
    padding: 14,
    marginTop: 8,
  },
  messageTherapistText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 15,
  },
  // Mood modal
  moodModal: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 36,
  },
  moodModalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0d0d0d',
    marginBottom: 4,
  },
  moodModalSubtitle: {
    color: '#0d0d0d',
    fontSize: 14,
    marginBottom: 20,
  },
  moodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  moodOption: {
    width: '30%',
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderRadius: 12,
    padding: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  moodOptionSelected: {
    borderColor: Colors.primary,
    backgroundColor: `${Colors.primary}12`,
  },
  moodEmoji: {
    fontSize: 28,
    marginBottom: 4,
  },
  moodLabel: {
    fontSize: 12,
    color: '#0d0d0d',
    fontWeight: '500',
  },
  moodModalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  moodSkipBtn: {
    flex: 1,
    padding: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d1d5db',
    alignItems: 'center',
  },
  moodSkipText: {
    color: '#0d0d0d',
    fontWeight: '600',
  },
  moodNextBtn: {
    flex: 2,
    padding: 14,
    borderRadius: 999,
    backgroundColor: Colors.primary,
    alignItems: 'center',
  },
  moodNextBtnDisabled: {
    backgroundColor: '#6b7280',
  },
  moodNextText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  moodJournalLabel: {
    fontSize: 14,
    color: '#0d0d0d',
    fontWeight: '500',
    marginBottom: 8,
  },
  moodJournalInput: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: '#0d0d0d',
    height: 100,
    marginBottom: 20,
  },
});

export default ClientHomeScreen;
