import { usePlatformFeatures, featureOn, SCREEN_FEATURE } from '../../utils/platformFeatures';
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
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchClientData, getCachedClientData, getCachedTherapistData } from '../../services/clientDataService';
import { api } from '../../services/apiClient';
import { TherapyColors as Colors } from '../../constants/colors';
import { buildProgressMetrics, overallProgressScore } from '../../utils/clientDashboardMetrics';
import { BarChart, LineChart, PieChart } from 'react-native-chart-kit';
import HeroArt from '../../components/HeroArt';
import ClinicianStatusBadge from '../../components/ClinicianStatusBadge';
import { pickLocation, flagFromCountry } from '../../components/LocationSummaryCardMobile';
import { resolveFileUrl } from '../../utils/mediaUrl';
import ZCGround from '../../components/ZCGround';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import TodaysMedsCardMobile from '../../components/TodaysMedsCardMobile';
import PhoneVerifyBannerMobile from '../../components/PhoneVerifyBannerMobile';
import { ClaimConfirmationsMobile } from '../../components/InsuranceMobile';
import { mergeLocationProfile, fetchAuthLocationProfile } from '../../utils/locationProfile';
import { ZC } from '../../constants/zencare';
import GlassFill, { glassStyle } from '../../components/GlassFill';
import AiAssistantFab from '../../components/AiAssistantFab';

import FaqSection from '../../components/FaqSection';
import TransferConsentCard from '../../components/TransferConsentCard';
import { MyQuestionnairesMobile } from '../../components/MeasuresMobile';
import { MyIntakeFormsMobile } from '../../components/IntakeMobile';
const { width } = Dimensions.get('window');

async function resolveMoodClientId(client) {
  return (await AsyncStorage.getItem('th.clientId')) || client?.id || (await AsyncStorage.getItem('th.userId'));
}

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
              .filter(s => s.status === 'scheduled' && new Date(s.scheduledTime || s.scheduledAt || s.startsAt) >= new Date())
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

  const loadDashboardData = async () => {
    try {
      setIsLoading(true);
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
      const upcomingCount = allCalls.filter(c => ['scheduled', 'pending', 'confirmed'].includes((c.status || '').toLowerCase())).length;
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
          datesSet.add(d.toISOString().split('T')[0]);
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
        if (d) datesSet.add(d.toISOString().split('T')[0]);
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
        .filter(s => s.status === 'scheduled')
        .map(s => ({ ...s, scheduledTime: s.scheduledTime?.toDate?.() || s.scheduledTime }))
        .filter(s => new Date(s.scheduledTime) >= now)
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
  const isScheduledDay = (date) => scheduledDates.has(date.toISOString().split('T')[0]);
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
      return t && new Date(t).toISOString().split('T')[0] === dateStr;
    });
  };
  const formatTimeOnly = (timestamp) => {
    const d = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };

  // Check if mood check-in is due (once per day)
  useEffect(() => {
    const checkMoodDue = async () => {
      const last = await AsyncStorage.getItem('lastMoodCheck');
      if (!last) { setShowMoodModal(true); return; }
      const lastDate = new Date(last).toDateString();
      if (lastDate !== new Date().toDateString()) setShowMoodModal(true);
    };
    checkMoodDue();
  }, []);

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
      await AsyncStorage.setItem('lastMoodCheck', new Date().toISOString());
      setShowMoodModal(false);
      setMoodStep(0);
      setSelectedMood(null);
      setMoodJournal('');
      if (moodClientId) await loadMoodDistribution(moodClientId);
      Alert.alert('Mood Saved', 'Your mood check-in has been recorded.');
    } catch (err) {
      console.error('Mood submit error:', err);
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
    { icon: 'chatbubbles-outline', label: 'Messages', screen: 'Messages', color: Colors.primary },
    { icon: 'videocam-outline', label: 'Video Call', screen: 'Video', color: '#2f7d5f' },
    { icon: 'calendar-outline', label: 'Book Session', screen: 'Schedule', color: '#734e12' },
    { icon: 'book-outline', label: 'Resources', screen: 'Resources', color: '#8B5CF6' },
  ];

  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Loading dashboard...</Text>
      </View>
    );
  }


  const homeLoc = pickLocation(locationProfile || clientData || {});

  return (
    <ZCGround>
<ScrollView showsVerticalScrollIndicator={false} 
      style={styles.container} 
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      {/* A transfer to another therapist waiting for this client's consent. */}
      <TransferConsentCard kind="THERAPY" />
      {featureOn(features, 'intakeForms') ? <MyIntakeFormsMobile /> : null}
      {featureOn(features, 'scoredMeasures') ? <MyQuestionnairesMobile /> : null}
      <View style={[styles.header, glassStyle]}>
        <GlassFill />
        {/* Behind the header content, faded left-to-right so the greeting
            stays on a near-solid surface. This screen was the last dashboard
            still on the old plain-text header, so a therapy client saw a
            different app from the one a doctor or medical patient saw. */}
        <HeroArt
          source={require('../../../assets/patient-hero.jpg')}
          scrim={'#ffffff'}
          width={210}
          opacity={1}
        />
        <View style={styles.headerTop}>
          <View style={{ flex: 1, paddingRight: 14, maxWidth: '60%' }}>
            <Text style={styles.greeting}>Welcome back,</Text>
            {/* The patient profile returns an empty fullName for therapy clients —
                the name lives on the user account, which is what the drawer reads.
                Fall through the same chain here so the greeting matches. */}
            <Text style={styles.name} numberOfLines={2}>
              {clientData?.name || clientData?.fullName || sessionName || 'Client'}
            </Text>
            <Text style={styles.headerDate}>
              {new Date().toLocaleDateString('en-US', {
                month: 'short', day: 'numeric',
              })}
            </Text>
          </View>
        </View>
      </View>

      {/* Stats Cards */}
      <View style={styles.statsRow}>
        <View style={[styles.statCard, glassStyle]}>
          <GlassFill />
          <Ionicons name="checkmark-circle" size={32} color="#10B981" />
          <Text style={styles.statNumber}>{sessionsCompleted}</Text>
          <Text style={styles.statLabel}>Sessions</Text>
        </View>
        <View style={[styles.statCard, glassStyle]}>
          <GlassFill />
          <Ionicons name="trending-up" size={32} color={Colors.primary} />
          <Text style={styles.statNumber}>{progressScore}%</Text>
          <Text style={styles.statLabel}>Progress</Text>
        </View>
        <View style={[styles.statCard, glassStyle]}>
          <GlassFill />
          <Ionicons name="calendar" size={32} color="#F59E0B" />
          <Text style={styles.statNumber}>{upcomingCount}</Text>
          <Text style={styles.statLabel}>New schedules</Text>
        </View>
      </View>

      {/* You, your therapist and the two things to reach for: one row.
          Therapist and location as small tiles, mood check-in and crisis help
          as round buttons with their own icon, so neither needs a sentence. */}
      <View style={styles.careRow}>
        {therapistData ? (
          <TouchableOpacity style={[styles.careTile, glassStyle]} onPress={() => navigation.navigate('Messages')} activeOpacity={0.85}>
            <GlassFill />
            {therapistData.photoURL && !photoFailed
              ? <Image source={{ uri: resolveFileUrl(therapistData.photoURL) }} style={styles.careAvatar} onError={() => setPhotoFailed(true)} />
              : <View style={[styles.careAvatar, styles.careAvatarEmpty]}><Text style={styles.careAvatarText}>{(therapistData.name || 'T').charAt(0).toUpperCase()}</Text></View>}
            <Text style={styles.careTileLabel}>Your therapist</Text>
            <Text style={styles.careTileTitle} numberOfLines={1}>{therapistData.name || 'Assigned'}</Text>
            <ClinicianStatusBadge status={therapistData} />
          </TouchableOpacity>
        ) : (
          /* No therapist yet → back into selection. Deliberately the exact
             inverse of the tile above, so a stale cached coupleId can never
             hide both. */
          <TouchableOpacity style={[styles.careTile, styles.careTileFind]} onPress={() => navigation.navigate('MatchTherapist')} activeOpacity={0.85}>
            <View style={[styles.careAvatar, styles.careAvatarEmpty]}><Ionicons name="search" size={18} color="#5046bd" /></View>
            <Text style={styles.careTileLabel}>No therapist yet</Text>
            <Text style={[styles.careTileTitle, { color: '#5046bd' }]} numberOfLines={1}>Find one</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={[styles.careTile, glassStyle]} onPress={() => navigation.navigate('Settings')} activeOpacity={0.85}>
          <GlassFill />
          <View style={[styles.careAvatar, styles.careFlag]}><Text style={{ fontSize: 20 }}>{flagFromCountry(homeLoc.country)}</Text></View>
          <Text style={styles.careTileLabel}>{homeLoc.country || 'Location'}</Text>
          <Text style={styles.careTileTitle} numberOfLines={1}>{[homeLoc.area || homeLoc.street, homeLoc.city].filter(Boolean)[0] || 'Add location'}</Text>
          <Text style={styles.careTileLink}>Update</Text>
        </TouchableOpacity>

      </View>

      {/* Log mood and Get help, on their own row under the tiles. */}
      <View style={styles.careButtonsRow}>
        <View style={styles.careRoundWrap}>
          <TouchableOpacity style={styles.careRoundRing} onPress={() => setShowMoodModal(true)}
            accessibilityLabel="Log how you feel" activeOpacity={0.85}>
            <LinearGradient colors={['#34d399', '#059669']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.careRound}>
              <Ionicons name="happy" size={30} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
          <Text style={styles.careRoundCaption}>Log mood</Text>
        </View>
        <View style={styles.careRoundWrap}>
          <TouchableOpacity style={[styles.careRoundRing, styles.careRoundRingCrisis]} onPress={() => setShowEmergencyModal(true)}
            accessibilityLabel="In crisis? Tap for immediate help" activeOpacity={0.85}>
            <LinearGradient colors={['#f87171', '#dc2626']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.careRound}>
              <Ionicons name="call" size={26} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
          <Text style={[styles.careRoundCaption, { color: '#b91c1c' }]}>Get help</Text>
        </View>
      </View>


      {/* Quick Actions */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsGrid}>
          {quickActions.map((action, index) => (
            <TouchableOpacity
              key={index}
              style={[styles.actionCard, glassStyle]}
              onPress={() => navigation.navigate(action.screen)}
            >
              <GlassFill />
              <View style={[styles.actionIconContainer, { backgroundColor: `${action.color}20` }]}>
                <Ionicons name={action.icon} size={28} color={action.color} />
              </View>
              <Text style={styles.actionLabel}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Live calendar - days with sessions marked */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>My sessions calendar</Text>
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
              const dateStr = day.toISOString().split('T')[0];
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
            {selectedDateForModal && selectedDateForModal >= new Date().toISOString().split('T')[0] ? (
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

      {/* Progress bar (same % as therapist dashboard) */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your progress</Text>
        {/* Same four metrics, same maths, as the web dashboard — see
            utils/clientDashboardMetrics.js. A metric with nothing recorded shows
            "—" and says why, rather than a 0% bar that reads as a real score. */}
        {/* Each metric is its own glass card, matching the therapist
            dashboard's panels. The colour is per-metric so the four are
            distinguishable at a glance rather than four identical violet bars —
            all four are dark enough to carry their own label on the tint. */}
        <View style={styles.metricGrid}>
          {progressMetrics.map((m) => {
            const hasValue = typeof m.value === 'number';
            const tint = METRIC_TINTS[m.key] || METRIC_TINTS.default;
            return (
              <View key={m.key} style={[styles.metricCard, glassStyle]}>
                <GlassFill />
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

      {/* Treatment goals — the client home screen showed none at all, even though
          the therapist sets them and the client's own dashboard tile counts them. */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your goals</Text>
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
                  color={done ? '#10b981' : '#cbd5e1'}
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

      {/* Next Session */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Upcoming Session</Text>
        {nextSession ? (
          <View style={styles.sessionCard}>
            <View style={styles.sessionHeader}>
              <Ionicons name="calendar" size={24} color={Colors.primary} />
              <Text style={styles.sessionDate}>{formatDate(nextSession.scheduledTime)}</Text>
            </View>
            {nextSession.notes && (
              <Text style={styles.sessionNotes} numberOfLines={2}>{nextSession.notes}</Text>
            )}
            <TouchableOpacity
              style={styles.viewDetailsButton}
              onPress={() => navigation.navigate('Schedule')}
            >
              <Text style={styles.viewDetailsText}>View Details</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={48} color={Colors.textSecondary} />
            <Text style={styles.emptyText}>No upcoming sessions</Text>
            <TouchableOpacity
              style={styles.scheduleButton}
              onPress={() => navigation.navigate('Video')}
            >
              <Text style={styles.scheduleButtonText}>Schedule a Session</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      {/* Until their phone is verified (only while SMS is set up). */}
      <PhoneVerifyBannerMobile />
      <ClaimConfirmationsMobile />
      {/* Medication reminders set in My Care, with today's doses. */}
      <TodaysMedsCardMobile navigation={navigation} careRoute="TherapyCare" accent="#5046bd" />

      {/* Psychiatry: shortcuts copied from MedicalHomeScreen's quick actions. */}
      {isPsychiatry ? (
        <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 12 }}>
          {[
            { icon: 'medkit-outline', label: 'Prescriptions', onPress: () => navigation.navigate('MedicalPrescriptions') },
            { icon: 'medical-outline', label: 'E-Pharmacy', onPress: () => navigation.getParent()?.navigate('EPharmacy') },
            { icon: 'time-outline', label: 'Timeline', onPress: () => navigation.navigate('MedicalTimeline') },
          ].map(a => (
            <TouchableOpacity key={a.label} onPress={a.onPress} activeOpacity={0.85}
              style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(80,70,189,0.22)' }}>
              <Ionicons name={a.icon} size={20} color="#5046bd" />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#5046bd' }}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {clientData?.coupleId ? (
        <TouchableOpacity
          style={styles.coupleBanner}
          onPress={() => navigation.navigate('CoupleDashboard', { coupleId: clientData.coupleId })}
        >
          <Ionicons name="people" size={20} color="#047857" />
          <Text style={styles.coupleBannerText}>Couple therapy hub — shared status & therapist</Text>
          <Ionicons name="chevron-forward" size={18} color="#047857" />
        </TouchableOpacity>
      ) : null}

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
                  <TouchableOpacity style={styles.moodSkipBtn} onPress={async () => { await AsyncStorage.setItem('lastMoodCheck', new Date().toISOString()); setShowMoodModal(false); }}>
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

      {/* Charts */}
      {sessionsByMonth.length > 0 && (() => {
        const groupedLabels = sessionsByMonth.flatMap(m => [m.month, '']);
        const groupedData = sessionsByMonth.flatMap(m => [m.completed, m.new]);
        const groupedColors = groupedData.map((_, i) => (opacity = 1) => (i % 2 === 0 ? '#10B981' : '#F59E0B'));
        return (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sessions per month</Text>
            <View style={[styles.chartCard, glassStyle]}>
            <GlassFill />
              <BarChart
                data={{
                  labels: groupedLabels,
                  datasets: [{ data: groupedData, colors: groupedColors }],
                }}
                width={width - 80}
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
                  <View style={[styles.chartLegendDot, { backgroundColor: '#10B981' }]} />
                  <Text style={styles.chartLegendText}>Completed</Text>
                </View>
                <View style={styles.chartLegendItem}>
                  <View style={[styles.chartLegendDot, { backgroundColor: '#F59E0B' }]} />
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
          <View style={[styles.chartCard, glassStyle]}>
            <GlassFill />
            <LineChart
              data={{
                labels: moodTrendData.map(d => d.label),
                datasets: [{ data: moodTrendData.map(d => d.mood) }],
              }}
              width={width - 80}
              height={200}
              chartConfig={{ ...chartConfig, color: () => '#8B5CF6' }}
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
          <View style={[styles.chartCard, glassStyle]}>
            <GlassFill />
            <PieChart
              data={moodDistribution}
              width={width - 80}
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

      {/* Weather: the last card on the page. Full width (squeezed into half a row it wrapped one letter per line). */}
      <WeatherCardMobile profile={locationProfile || clientData} />
    </ScrollView>
      <AiAssistantFab careService="therapy" wakeWord />
    </ZCGround>
  );
};

/**
 * One colour per progress metric.
 *
 * Every bar used to be the same violet, so four different measurements looked
 * like one repeated. Each value clears 4.5:1 on a glass card, so it can carry
 * its own percentage as text rather than only tinting the bar.
 */
const METRIC_TINTS = {
  wellbeing: '#5046bd',   // violet — the module accent
  goals:     '#0f5628',   // green
  sessions:  '#2f6d9e',   // blue
  consistency: '#734e12', // amber
  default:   '#5046bd',
};

const styles = StyleSheet.create({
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
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  contentContainer: {
    padding: 20,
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
  header: {
    // Glass panel, matching the therapist dashboard. A column now, because the
    // artwork occupies the right side — a row put the greeting under it.
    marginHorizontal: 4,
    marginBottom: 16,
    borderRadius: 20,
    padding: 18,
    minHeight: 185,
    overflow: 'hidden',
  },
  headerTop: { flexDirection: 'row', alignItems: 'flex-start' },
  greeting: {
    fontSize: 15,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
    lineHeight: 22,
    maxWidth: '74%',
    flexShrink: 1,
  },
  headerDate: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 4,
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
  careRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  careButtonsRow: { flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: 18 },
  careTile: {
    flex: 1, minWidth: 0, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 8,
    alignItems: 'center', overflow: 'hidden',
  },
  careTileFind: { backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#a5b4fc' },
  careAvatar: { width: 46, height: 46, borderRadius: 23, marginBottom: 5, borderWidth: 2, borderColor: '#fff' },
  careAvatarEmpty: { backgroundColor: '#ede9fe', alignItems: 'center', justifyContent: 'center' },
  careAvatarText: { color: '#5046bd', fontWeight: '800', fontSize: 16 },
  careFlag: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center', justifyContent: 'center' },
  careTileLabel: { fontSize: 10.5, color: '#64748b', fontWeight: '600' },
  careTileTitle: { fontSize: 13, fontWeight: '800', color: '#0f172a', marginTop: 1, maxWidth: '100%' },
  careTileLink: { fontSize: 11, fontWeight: '700', color: '#5046bd', marginTop: 3 },
  careRoundWrap: { alignItems: 'center', width: 64, paddingTop: 8 },
  // A soft halo around a solid gradient disc: visible on the pale glass ground.
  careRoundRing: {
    width: 60, height: 60, borderRadius: 30, padding: 4, backgroundColor: 'rgba(16,185,129,0.18)',
    shadowColor: '#059669', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 6,
  },
  careRoundRingCrisis: { backgroundColor: 'rgba(239,68,68,0.18)', shadowColor: '#dc2626' },
  careRound: { flex: 1, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  careRoundCaption: { fontSize: 11.5, fontWeight: '800', color: '#047857', marginTop: 6 },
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
    backgroundColor: '#eef2ff',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#a5b4fc',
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
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
        borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  statNumber: {
    fontSize: 28,
    fontWeight: 'bold',
    color: Colors.text,
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 4,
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
  goalRowPct: { fontSize: 12, fontWeight: '700', color: '#6366f1' },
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
  calendarCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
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
    width: (width - 64) / 7,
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
    width: (width - 64) / 7,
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
    color: '#0d0d0d',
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
  chartCard: {
        borderRadius: 16,
    padding: 12,
    alignItems: 'center',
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
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    width: '48%',
        borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  actionIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  actionLabel: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
  },
  sessionCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  sessionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sessionDate: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    marginLeft: 12,
  },
  sessionNotes: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 12,
  },
  viewDetailsButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  viewDetailsText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyState: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: Colors.textSecondary,
    marginTop: 12,
    marginBottom: 20,
  },
  scheduleButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  scheduleButtonText: {
    color: Colors.surface,
    fontSize: 16,
    fontWeight: '600',
  },
  // Emergency banner
  coupleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  coupleBannerText: { flex: 1, color: '#047857', fontWeight: '600', fontSize: 14 },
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
    color: '#0d0d0d',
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
    backgroundColor: '#9ca3af',
  },
  moodNextText: {
    color: '#0d0d0d',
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
