import { IconBubbleMobile } from '../../components/EmptyStateMobile';
import { usePlatformFeatures, featureOn, SCREEN_FEATURE } from '../../utils/platformFeatures';
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Image, Dimensions,
  Modal, TextInput, Alert, KeyboardAvoidingView, Platform, Switch, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HeroArt from '../../components/HeroArt';
import { LineChart, PieChart } from 'react-native-chart-kit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, getStoredUserId } from '../../services/apiClient';
import { fetchClientAppointments, fetchClientPrescriptions } from '../../services/doctorDataService';
import { MedicalColors } from '../../constants/colors';
import LocationSummaryCardMobile from '../../components/LocationSummaryCardMobile';
import { mergeLocationProfile } from '../../utils/locationProfile';
import WeatherCardMobile from '../../components/WeatherCardMobile';
import TodaysMedsCardMobile from '../../components/TodaysMedsCardMobile';
import PhoneVerifyBannerMobile from '../../components/PhoneVerifyBannerMobile';
import { ClaimConfirmationsMobile } from '../../components/InsuranceMobile';
import { dateMillis, formatDate } from '../../utils/dateDisplay';
import { resolveFileUrl } from '../../utils/mediaUrl';
import AiAssistantFab from '../../components/AiAssistantFab';
import SymptomTriageCard from '../../components/SymptomTriageCard';

import FaqSection from '../../components/FaqSection';
import TransferConsentCard from '../../components/TransferConsentCard';
import { MyQuestionnairesMobile } from '../../components/MeasuresMobile';
import { MyIntakeFormsMobile } from '../../components/IntakeMobile';
const EMPTY_VITALS = { bpSystolic: '', bpDiastolic: '', heartRate: '', respiratoryRate: '', spo2: '', temperature: '', tempUnit: 'C' };

// How the daily check-in prompt paces itself. A logged check-in keeps it away
// for a full day; dismissing it only snoozes, so it can still catch the patient
// later the same day without reappearing on every visit to this screen.
const FEELING_PROMPT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FEELING_SNOOZE_MS = 4 * 60 * 60 * 1000;

// Per-user, because these live on a shared device: an unscoped key let one
// account's dismissal silence the prompt for the next person to sign in.
const feelingStampKey = (uid) => `lastDailyFeeling_${uid}`;
const feelingSnoozeKey = (uid) => `dailyFeelingSnooze_${uid}`;

const SCREEN_WIDTH = Dimensions.get('window').width - 32;

// Mood chips read at a glance rather than as five identical grey pills.
const MOOD_TINT = {
  Great: '#bbf7d0', Good: '#d9f99d', Okay: '#fef08a', Poor: '#fed7aa', Bad: '#fecaca',
};

/** One-line summary of a vitals reading, for the dashboard card. */
function summariseVitals(v) {
  if (!v) return '';
  const bits = [];
  if (v.bpSystolic && v.bpDiastolic) bits.push(`BP ${v.bpSystolic}/${v.bpDiastolic}`);
  if (v.heartRate) bits.push(`HR ${v.heartRate}`);
  if (v.spo2) bits.push(`SpO2 ${v.spo2}%`);
  if (v.temperature) bits.push(`${v.temperature}\u00b0${v.tempUnit || 'C'}`);
  return bits.length ? bits.join(' \u00b7 ') : 'Recorded';
}

function getInitials(name) {
  if (!name) return 'D';
  const p = name.trim().split(' ').filter(Boolean);
  return p.length >= 2 ? (p[0][0] + p[p.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}

/** Local YYYY-MM-DD. Using toISOString() here would shift the day across UTC. */
function ymdLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** The 6x7 grid for a month, padded with the surrounding days. */
function getCalendarDays(monthDate) {
  const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

// Build last-6-months appointment frequency data for LineChart
function buildMonthlyData(appointments) {
  const months = [];
  const labels = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(d.toLocaleString('default', { month: 'short' }));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push(appointments.filter(a => (a.date || '').startsWith(key)).length);
  }
  return { labels, data: months };
}

// Build appointment status breakdown for PieChart
function buildStatusData(appointments) {
  const counts = { confirmed: 0, pending: 0, completed: 0, cancelled: 0 };
  appointments.forEach(a => { if (a.status in counts) counts[a.status]++; });
  const colors = { confirmed: '#22c55e', pending: '#f59e0b', completed: '#3b82f6', cancelled: '#ef4444' };
  return Object.entries(counts)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ name: k.charAt(0).toUpperCase() + k.slice(1), population: v, color: colors[k], legendFontColor: MedicalColors.textSecondary, legendFontSize: 12 }));
}

const MedicalHomeScreen = ({ navigation }) => {
  const features = usePlatformFeatures();
  const [appointments, setAppointments] = useState([]);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  // Days that have an appointment. `date` is already a local YYYY-MM-DD string,
  // so it is compared as-is — no timezone conversion to drift the day.
  const appointmentDates = React.useMemo(() => {
    const set = new Set();
    (appointments || []).forEach((a) => {
      if (String(a.status || '').toLowerCase() === 'cancelled') return;
      const raw = a.date || a.scheduledAt || a.appointmentDate;
      if (!raw) return;
      if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
        set.add(raw.slice(0, 10));
        return;
      }
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) set.add(ymdLocal(d));
    });
    return set;
  }, [appointments]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [userName, setUserName] = useState('');
  const [userPhotoURL, setUserPhotoURL] = useState(null);
  const [locationProfile, setLocationProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [newBookingDoctor, setNewBookingDoctor] = useState(null);
  const [primaryDoctor, setPrimaryDoctor] = useState(null);
  const [patientStatus, setPatientStatus] = useState('active'); // 'active' | 'discharged'

  // "Tell doctor what's wrong" — for patients who skipped onboarding
  const [showIntakeBtn, setShowIntakeBtn] = useState(false);
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [intakeForm, setIntakeForm] = useState({ complaint: '', duration: '', severity: '', symptoms: '', notes: '' });
  const [submittingIntake, setSubmittingIntake] = useState(false);

  // Daily feeling modal
  const [showFeelingModal, setShowFeelingModal] = useState(false);
  const [feelingForm, setFeelingForm] = useState({ mood: '', painLevel: '', symptoms: '', medications: '', notes: '' });
  const [submittingFeeling, setSubmittingFeeling] = useState(false);

  // Vitals modal
  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [vitalsForm, setVitalsForm] = useState({ ...EMPTY_VITALS });
  const [submittingVitals, setSubmittingVitals] = useState(false);

  // Quick log dropdown (+ button)
  const [hasLoggedVitals, setHasLoggedVitals] = useState(false);
  // The last reading on file, plus whether the modal is reading it back or
  // editing it. Editing always starts from this so "save" amends the most
  // recent entry rather than making the patient retype it.
  const [latestVitals, setLatestVitals] = useState(null);
  const [vitalsMode, setVitalsMode] = useState('edit');
  const [showLogDropdown, setShowLogDropdown] = useState(false);
  const [latestFeeling, setLatestFeeling] = useState(null);
  const [feelingHistory, setFeelingHistory] = useState([]);

  useEffect(() => {
    loadData();
  }, []);

  // Coming back from Settings after saving a location used to show the old one:
  // this screen loads once on mount and nothing told it the address had moved.
  // Only the location is re-read — a full loadData() on every focus would refetch
  // the whole dashboard and re-run the daily check-in prompt.
  useEffect(() => {
    const reloadLocation = async () => {
      try {
        const uid = await getStoredUserId();
        if (!uid) return;
        const patData = await api(`/api/v1/patients/${uid}`).catch(() => null);
        if (patData) setLocationProfile((prev) => mergeLocationProfile(prev, patData));
      } catch (_) {}
    };
    const unsubscribe = navigation.addListener('focus', reloadLocation);
    // The location found right after sign-in arrives after this screen loaded.
    const sub = DeviceEventEmitter.addListener('locationUpdated', reloadLocation);
    return () => { unsubscribe(); sub.remove(); };
  }, [navigation]);

  const loadData = async () => {
    setIsLoading(true);
    // Most recent server-side check-in. Declared here, not inside the block that
    // fills it: the daily check-in prompt below reads it, and a block-scoped
    // const made that throw (silently caught) so the prompt never appeared.
    let lastCheckInAt = 0;
    try {
      const name = await AsyncStorage.getItem('userName');
      setUserName(name || 'Patient');

      const clientId = await getStoredUserId();
      if (clientId) {
        const patData = await api(`/api/v1/patients/${clientId}`).catch(() => null);
        if (patData) {
          if (patData.photoURL) setUserPhotoURL(patData.photoURL);
          setLocationProfile((prev) => mergeLocationProfile(prev, patData));
          setPatientStatus(patData.status || 'active');
          // The backend keeps the last reading on the profile as `vitalsLatestJson`
          // (a JSON string). `vitals.latest` is the old Firestore shape and has
          // never existed server-side, so this was always false and the logged
          // state never appeared.
          const rawVitals = patData.vitalsLatestJson;
          let parsedVitals = null;
          try {
            parsedVitals = typeof rawVitals === 'string' && rawVitals.trim()
              ? JSON.parse(rawVitals)
              : (rawVitals && typeof rawVitals === 'object' ? rawVitals : null);
          } catch (_) { parsedVitals = null; }
          setLatestVitals(parsedVitals);
          setHasLoggedVitals(!!parsedVitals);
        }

        const [appts, rxs] = await Promise.all([
          fetchClientAppointments(clientId),
          fetchClientPrescriptions(clientId),
        ]);
        setAppointments(appts);
        setPrescriptions(rxs);

        const feelings = await api(`/api/v1/patients/${clientId}/daily-feelings`).catch(() => []) || [];
        if (feelings.length > 0) {
          const sorted = [...feelings].sort((a, b) => (dateMillis(b.createdAt) || 0) - (dateMillis(a.createdAt) || 0));
          setLatestFeeling(sorted[0]);
          // The dashboard card shows a short run of recent check-ins; the web
          // dashboard has always charted these and mobile showed nothing at all.
          setFeelingHistory(sorted.slice(0, 5));
        }
        // The server is the authority on whether a check-in already exists. The
        // AsyncStorage stamp below is only a fast path, and is empty after a
        // reinstall or on a second device.
        lastCheckInAt = feelings.reduce((max, f) => Math.max(max, dateMillis(f.createdAt) || 0), 0);

        // A patient is "assigned" to a doctor through an appointment OR a
        // prescription. Prefer the most recent appointment's doctor; otherwise fall
        // back to whoever prescribed for them, so a patient who already has a doctor
        // isn't pushed to "Find a Doctor" when booking.
        const withDoc = appts.filter(a => a.doctorId && a.status !== 'cancelled').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const rxWithDoc = (rxs || []).find(r => r.doctorId);
        const assigned = withDoc[0] || rxWithDoc || null;
        if (assigned) {
          const pd = { id: assigned.doctorId, name: assigned.doctorName || 'Doctor', spec: assigned.doctorSpecialization || 'Medical Doctor', photoURL: null };
          // The appointment row often lacks the doctor's name (falls back to
          // "Doctor" → renders as "Dr. Doctor"). Use the canonical doctor record
          // — same source the detail screen reads — for the real name and spec.
          const drData = await api(`/api/v1/doctors/${pd.id}`).catch(() => null);
          if (drData) {
            pd.name = drData.name || drData.fullName || drData.displayName || pd.name;
            pd.spec = drData.specialization || drData.specialty || pd.spec;
            pd.photoURL = drData.photoURL || null;
          }
          setPrimaryDoctor(pd);
          await AsyncStorage.removeItem('th.newBookingDoctor');
          setNewBookingDoctor(null);
        } else {
          const cached = await AsyncStorage.getItem('th.newBookingDoctor');
          if (cached) setNewBookingDoctor(JSON.parse(cached));
        }

        const intakeData = await api(`/api/v1/patients/${clientId}/medical-intake`).catch(() => null);
        const intakeDone = await AsyncStorage.getItem('intakeSubmitted');
        setShowIntakeBtn(!intakeData && !intakeDone);
      }

      // Daily check-in prompt. It used to consult only the AsyncStorage stamp,
      // which is written on SUBMIT alone — so dismissing the modal recorded
      // nothing and it popped up again every single time the patient came back
      // to this screen. Two things now suppress it: a check-in logged within
      // the last day (read from the server, so it survives a reinstall), and a
      // dismissal, which snoozes for a few hours rather than forever.
      try {
        const stamp = parseInt(await AsyncStorage.getItem(feelingStampKey(clientId))) || 0;
        const snoozedUntil = parseInt(await AsyncStorage.getItem(feelingSnoozeKey(clientId))) || 0;
        const lastLogged = Math.max(lastCheckInAt, stamp);
        const now = Date.now();
        if (now - lastLogged > FEELING_PROMPT_INTERVAL_MS && now > snoozedUntil) {
          // Delay 2s so screen loads first
          setTimeout(() => setShowFeelingModal(true), 2000);
        }
      } catch (_) {}
    } catch (error) {
      console.error('Error loading medical home data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const submitIntake = async () => {
    if (!intakeForm.complaint.trim()) { Alert.alert('Required', 'Please describe your main complaint.'); return; }
    setSubmittingIntake(true);
    try {
      const uid = await getStoredUserId();
      await api(`/api/v1/patients/${uid}/medical-intake`, { method: 'PUT', body: { ...intakeForm, patientId: uid } });
      await AsyncStorage.setItem('intakeSubmitted', '1');
      setShowIntakeBtn(false);
      setShowIntakeModal(false);
      Alert.alert('Submitted', 'Your doctor has been notified. They will review your complaint soon.');
    } catch { Alert.alert('Error', 'Could not submit. Please try again.'); }
    finally { setSubmittingIntake(false); }
  };

  // Closing the check-in without submitting has to be recorded, or the prompt
  // cannot tell "already asked and declined" from "never asked today" and
  // re-opens the moment the patient navigates back here.
  const dismissFeelingModal = async () => {
    setShowFeelingModal(false);
    try {
      const uid = await getStoredUserId();
      if (uid) await AsyncStorage.setItem(feelingSnoozeKey(uid), String(Date.now() + FEELING_SNOOZE_MS));
    } catch (_) {}
  };

  const submitFeeling = async () => {
    if (!feelingForm.mood) { Alert.alert('Required', 'Please select how you are feeling.'); return; }
    setSubmittingFeeling(true);
    try {
      const uid = await getStoredUserId();
      await api(`/api/v1/patients/${uid}/daily-feelings`, {
        method: 'POST',
        body: { patientId: uid, mood: feelingForm.mood, painLevel: parseInt(feelingForm.painLevel) || 0, symptoms: feelingForm.symptoms.split(',').map(s => s.trim()).filter(Boolean), medications: feelingForm.medications, notes: feelingForm.notes },
      });
      await AsyncStorage.setItem(feelingStampKey(uid), String(Date.now()));
      await AsyncStorage.removeItem(feelingSnoozeKey(uid));
      // Update latestFeeling so next open is pre-filled with what was just submitted
      const justLogged = {
        mood: feelingForm.mood,
        painLevel: parseInt(feelingForm.painLevel) || 0,
        symptoms: feelingForm.symptoms.split(',').map(x => x.trim()).filter(Boolean),
        medications: feelingForm.medications,
        notes: feelingForm.notes,
        createdAt: new Date().toISOString(),
      };
      setFeelingHistory(prev => [justLogged, ...prev].slice(0, 5));
      setLatestFeeling({
        mood: feelingForm.mood,
        painLevel: parseInt(feelingForm.painLevel) || 0,
        symptoms: feelingForm.symptoms.split(',').map(s => s.trim()).filter(Boolean),
        medications: feelingForm.medications,
        notes: feelingForm.notes,
      });
      setShowFeelingModal(false);
      setFeelingForm({ mood: '', painLevel: '', symptoms: '', medications: '', notes: '' });
      Alert.alert('Thank you!', 'Your daily check-in has been recorded and shared with your doctor.');
    } catch { Alert.alert('Error', 'Could not submit. Please try again.'); }
    finally { setSubmittingFeeling(false); }
  };

  const openVitals = (mode) => {
    setVitalsMode(mode);
    setVitalsForm(latestVitals ? { ...EMPTY_VITALS, ...latestVitals } : { ...EMPTY_VITALS });
    setShowVitalsModal(true);
  };

  const submitVitals = async () => {
    const hasData = Object.entries(vitalsForm).some(([k, v]) => k !== 'tempUnit' && v.trim() !== '');
    if (!hasData) { Alert.alert('Required', 'Please enter at least one vital sign.'); return; }
    setSubmittingVitals(true);
    try {
      const uid = await getStoredUserId();
      const payload = { bpSystolic: vitalsForm.bpSystolic.trim(), bpDiastolic: vitalsForm.bpDiastolic.trim(), heartRate: vitalsForm.heartRate.trim(), respiratoryRate: vitalsForm.respiratoryRate.trim(), spo2: vitalsForm.spo2.trim(), temperature: vitalsForm.temperature.trim(), tempUnit: vitalsForm.tempUnit };
      await api(`/api/v1/patients/${uid}/vitals`, { method: 'POST', body: payload });
      setHasLoggedVitals(true);
      setLatestVitals({ ...payload, recordedAt: new Date().toISOString() });
      setShowVitalsModal(false);
      setVitalsForm({ ...EMPTY_VITALS });
      Alert.alert('Saved', 'Your vitals have been recorded and shared with your doctor.');
    } catch { Alert.alert('Error', 'Could not save vitals. Please try again.'); }
    finally { setSubmittingVitals(false); }
  };

  const openDailyCheckIn = () => {
    setShowLogDropdown(false);
    if (latestFeeling) {
      setFeelingForm({
        mood: latestFeeling.mood || '',
        painLevel: latestFeeling.painLevel != null ? String(latestFeeling.painLevel) : '',
        symptoms: Array.isArray(latestFeeling.symptoms)
          ? latestFeeling.symptoms.join(', ')
          : (latestFeeling.symptoms || ''),
        medications: latestFeeling.medications || '',
        notes: latestFeeling.notes || '',
      });
    } else {
      setFeelingForm({ mood: '', painLevel: '', symptoms: '', medications: '', notes: '' });
    }
    setShowFeelingModal(true);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const upcomingAppointments = appointments.filter(
    (a) => a.status !== 'completed' && a.status !== 'cancelled'
  );
  const completedCount = appointments.filter((a) => a.status === 'completed').length;

  const getStatusColor = (status) => {
    switch (status) {
      case 'confirmed': return MedicalColors.success;
      case 'pending': return MedicalColors.warning;
      case 'cancelled': return MedicalColors.error;
      case 'completed': return MedicalColors.textLight;
      default: return MedicalColors.textSecondary;
    }
  };

  // Recent activity: merge appointments + prescriptions, sort by most recent
  const recentActivity = [
    ...appointments.slice(0, 5).map(a => ({
      id: 'appt_' + a.id,
      type: 'appointment',
      title: `Appointment with Dr. ${a.doctorName || 'Doctor'}`,
      subtitle: a.date ? `${a.date}${a.time ? ' at ' + a.time : ''}` : 'Date TBD',
      status: a.status,
      date: a.date || '',
      icon: 'calendar-outline',
      iconColor: MedicalColors.primary,
      iconBg: '#eff6ff',
    })),
    ...prescriptions.slice(0, 5).map(rx => ({
      id: 'rx_' + rx.id,
      type: 'prescription',
      title: rx.medication || rx.medicationName || 'Prescription',
      subtitle: `Dr. ${rx.doctorName || 'Doctor'}${rx.dosage ? ' · ' + rx.dosage : ''}`,
      status: 'active',
      date: rx.date || '',
      icon: 'medkit-outline',
      iconColor: '#059669',
      iconBg: '#f0fdf4',
    })),
  ]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 6);

  const monthlyData = buildMonthlyData(appointments);
  const pieData = buildStatusData(appointments);

  const quickActions = [
    primaryDoctor
      ? { icon: 'calendar-outline', label: 'Book Appointment', color: '#1d4ed8', bg: '#dfeafc', onPress: () => navigation.navigate('MedicalAppointments') }
      : { icon: 'search-outline', label: 'Find Doctor', color: '#1d4ed8', bg: '#dfeafc', onPress: () => navigation.getParent()?.navigate('DoctorSearch') },
    { icon: 'videocam-outline', label: 'Video Calls', color: '#7c3aed', bg: '#eee7ff', onPress: () => navigation.navigate('MedicalVideo') },
    { icon: 'chatbubbles-outline', label: 'Messages', color: '#0ea5e9', bg: '#dff4ff', onPress: () => navigation.navigate('MedicalMessages') },
    { icon: 'medkit-outline', label: 'Prescriptions', color: '#10b981', bg: '#dcfce7', onPress: () => navigation.navigate('MedicalPrescriptions') },
    { icon: 'document-text-outline', label: 'Medical History', color: '#f59e0b', bg: '#fff3d6', onPress: () => navigation.navigate('MedicalHistory') },
    { icon: 'shield-checkmark-outline', label: 'Insurance', color: '#0ea5e9', bg: '#dff6ff', onPress: () => navigation.getParent()?.navigate('InsuranceDetails') },
    { icon: 'call-outline', label: 'Emergency Contacts', color: '#f97316', bg: '#ffedd5', onPress: () => navigation.getParent()?.navigate('EmergencyContact') },
    { icon: 'download-outline', label: 'Health Records', color: '#22c55e', bg: '#dcfce7', onPress: () => navigation.getParent()?.navigate('HealthRecords') },
    { icon: 'heart-outline', label: 'Record Vitals', color: '#ef4444', bg: '#ffe4e6', onPress: () => navigation.getParent()?.navigate('HealthRecords') },
    { icon: 'medical-outline', label: 'E-Pharmacy', color: '#7c3aed', bg: '#f3e8ff', onPress: () => navigation.getParent()?.navigate('EPharmacy') },
    { icon: 'person-circle-outline', label: 'My Profile', color: '#64748b', bg: '#e2e8f0', onPress: () => navigation.navigate('MedicalSettings') },
    { icon: 'alert-circle-outline', label: 'Support', color: '#ef4444', bg: '#ffe4e6', onPress: () => navigation.getParent()?.navigate('Support') },
  ];

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={MedicalColors.primary} />
      </View>
    );
  }

  return (
    <>
    <ScrollView
      style={styles.container}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MedicalColors.primary} />
      }
    >
      {/* A transfer of this patient's care waiting for their consent. */}
      <TransferConsentCard kind="MEDICAL" />
      {featureOn(features, 'intakeForms') ? <MyIntakeFormsMobile accent="#1e6bb8" /> : null}
      {featureOn(features, 'scoredMeasures') ? <MyQuestionnairesMobile accent="#1e6bb8" /> : null}
      {/* Welcome Banner */}
      <View style={styles.welcomeCard}>
        {/* Behind the header content, faded left-to-right so the
            greeting stays on a near-solid surface. */}
        <HeroArt
          source={require('../../../assets/patient-hero.jpg')}
          scrim={MedicalColors.primary}
          width={210}
          opacity={1}
        />
        {/* Half the card for the greeting, half for the artwork. The avatar
            and the "Active" badge were both here and in the drawer; one of
            each is enough and the drawer is where a profile belongs. */}
        <View style={styles.welcomeCopy}>
          <Text style={styles.welcomeGreeting}>Hello, {userName.split(' ')[0]}</Text>
          <Text style={styles.welcomeSubtitle}>How are you feeling today?</Text>
          {!primaryDoctor && (
            <TouchableOpacity
              style={styles.findDoctorButton}
              onPress={() => navigation.getParent()?.navigate('DoctorSearch')}
            >
              <Ionicons name="search" size={16} color="#1d4ed8" />
              <Text style={styles.findDoctorText}>Find a Doctor</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      {/* Your Doctor Card */}
      {primaryDoctor && (
        <View style={styles.yourDoctorCard}>
          <View style={styles.ydLabelRow}>
            <Ionicons name="heart" size={13} color="rgba(255,255,255,0.7)" />
            <Text style={styles.ydLabel}>Your Doctor</Text>
          </View>
          <TouchableOpacity
            style={styles.ydBody}
            activeOpacity={0.8}
            onPress={() => navigation.getParent()?.navigate('DoctorDetail', { doctorId: primaryDoctor.id })}
          >
            <View style={styles.ydAvatar}>
              {primaryDoctor.photoURL ? (
                <Image source={{ uri: resolveFileUrl(primaryDoctor.photoURL)}} style={{ width: '100%', height: '100%', borderRadius: 24 }} />
              ) : (
                <Text style={styles.ydAvatarText}>{getInitials(primaryDoctor.name)}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.ydName}>Dr. {primaryDoctor.name}</Text>
              <Text style={styles.ydSpec}>{primaryDoctor.spec}</Text>
              <Text style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 2 }}>Tap to view profile →</Text>
            </View>
            <View style={styles.ydActions}>
              <TouchableOpacity
                style={styles.ydBtnPrimary}
                onPress={() => navigation.navigate('MedicalAppointments')}
              >
                <Ionicons name="calendar-outline" size={14} color="#fff" />
                <Text style={styles.ydBtnPrimaryText}>Schedule</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.ydBtnOutline}
                onPress={() => navigation.navigate('MedicalMessages')}
              >
                <Ionicons name="chatbubbles-outline" size={14} color="rgba(255,255,255,0.85)" />
                <Text style={styles.ydBtnOutlineText}>Message</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Quick Actions */}
      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.quickActionsCard}>
        <View style={styles.quickGrid}>
          {quickActions.map((action) => {
            const isPrimary = action.label === 'Book Appointment';
            return (
              <TouchableOpacity
                key={action.label}
                style={[styles.quickBtn, isPrimary && styles.quickBtnPrimary]}
                onPress={action.onPress}
                activeOpacity={0.9}
              >
                <View style={[styles.quickIcon, { backgroundColor: action.bg }]}>
                  <Ionicons name={action.icon} size={20} color={action.color} />
                </View>
                <Text style={[styles.quickLabel, { color: action.color }]}>{action.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* One card, not two. Both answer "where am I and what is it like" —
          as separate surfaces with their own padding the row read as clutter.
          The weather re-reads whenever the coordinates change, so updating
          the location updates the weather. */}
      <View style={styles.metaCard}>
        <View style={styles.metaCardLeft}>
          <LocationSummaryCardMobile
            embedded
            profile={locationProfile}
            onEdit={() => navigation.navigate('MedicalSettings')}
          />
        </View>
      </View>


      {/* Until their phone is verified (only while SMS is set up). */}
      <PhoneVerifyBannerMobile />
      <ClaimConfirmationsMobile />
      {/* Medication reminders set in My Care, with today's doses. */}
      <TodaysMedsCardMobile navigation={navigation} careRoute="MedicalCare" accent="#1e6bb8" />

      {/* Level-of-care suggestion before booking, matching web. The server's
          pattern-based safety layer outranks the model, and the card hides the
          booking button when it says "go now". */}
      <SymptomTriageCard
        accent={MedicalColors.primary}
        onBook={() => navigation.navigate('MedicalAppointments')}
      />

      {/* Find Doctor CTA Banner */}
      {!primaryDoctor && !newBookingDoctor && (
        <TouchableOpacity
          style={styles.findDoctorBanner}
          onPress={() => navigation.getParent()?.navigate('DoctorSearch')}
          activeOpacity={0.85}
        >
          <View style={styles.fdbIconWrap}>
            <Ionicons name="person-circle-outline" size={30} color={MedicalColors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fdbTitle}>You haven't found a doctor yet</Text>
            <Text style={styles.fdbSub}>Tap to search our network of licensed physicians →</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Daily check-in history. Mobile could log a check-in but never showed one
          back, so a patient had no way to see what they had recorded — the web
          dashboard has charted these all along. */}
      {feelingHistory.length > 0 && (
        <View style={styles.checkInCard}>
          <View style={styles.checkInHeader}>
            <Ionicons name="happy-outline" size={18} color="#2563eb" />
            <Text style={styles.checkInTitle}>Daily Check-Ins</Text>
            <TouchableOpacity onPress={openDailyCheckIn} activeOpacity={0.8}>
              <Text style={styles.checkInAction}>Log today</Text>
            </TouchableOpacity>
          </View>
          {feelingHistory.map((f, i) => (
            <View key={f.id || i} style={[styles.checkInRow, i === feelingHistory.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[styles.checkInMoodChip, { backgroundColor: MOOD_TINT[f.mood] || '#e2e8f0' }]}>
                <Text style={styles.checkInMoodText}>{f.mood || '—'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.checkInMeta}>
                  Pain {f.painLevel != null ? f.painLevel : '—'}/10
                  {Array.isArray(f.symptoms) && f.symptoms.length ? ` \u00b7 ${f.symptoms.join(', ')}` : ''}
                </Text>
                {f.notes ? <Text style={styles.checkInNotes} numberOfLines={1}>{f.notes}</Text> : null}
              </View>
              <Text style={styles.checkInDate}>{formatDate(f.createdAt)}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Vitals row — big button (first time only) + always-visible "+" quick log button */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12, zIndex: 50 }}>
        {!hasLoggedVitals ? (
          <TouchableOpacity style={[styles.vitalsBtn, { flex: 1, marginBottom: 0 }]} onPress={() => setShowVitalsModal(true)} activeOpacity={0.85}>
            <View style={styles.vitalsBtnIcon}>
              <Ionicons name="pulse" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.vitalsBtnTitle}>Log Your Vitals</Text>
              <Text style={styles.vitalsBtnSub}>Blood pressure, heart rate, SpO2, temperature</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#fff" />
          </TouchableOpacity>
        ) : (
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#f0fdf4', borderRadius: 14, padding: 12, borderWidth: 1.5, borderColor: '#bbf7d0' }}>
            <Ionicons name="checkmark-circle" size={18} color="#16a34a" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f5628' }}>Vitals logged</Text>
              <Text style={{ fontSize: 11, color: '#4d9c68', marginTop: 1 }} numberOfLines={1}>
                {summariseVitals(latestVitals) || 'Tap view to see your readings'}
              </Text>
            </View>
            {/* View reads the most recent entry back; Edit opens it prefilled so
                saving updates it rather than starting from blank. */}
            <TouchableOpacity style={styles.vitalsMiniBtn} onPress={() => openVitals('view')} activeOpacity={0.8}>
              <Text style={styles.vitalsMiniBtnText}>View</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.vitalsMiniBtn, styles.vitalsMiniBtnSolid]} onPress={() => openVitals('edit')} activeOpacity={0.8}>
              <Text style={[styles.vitalsMiniBtnText, { color: '#fff' }]}>Edit</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* + Quick Log dropdown button */}
        <View style={{ position: 'relative' }}>
          <TouchableOpacity
            style={styles.plusLogBtn}
            onPress={() => setShowLogDropdown(v => !v)}
            activeOpacity={0.8}
          >
            <Ionicons name={showLogDropdown ? 'close' : 'add'} size={22} color="#fff" />
          </TouchableOpacity>

          {showLogDropdown && (
            <View style={styles.logDropdown}>
              <TouchableOpacity
                style={styles.logDropdownItem}
                onPress={() => { setShowLogDropdown(false); setShowVitalsModal(true); }}
                activeOpacity={0.7}
              >
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#fef2f2', justifyContent: 'center', alignItems: 'center' }}>
                  <Ionicons name="pulse-outline" size={16} color="#dc2626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logDropdownTitle}>Log Vitals</Text>
                  <Text style={styles.logDropdownSub}>Update your readings</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.logDropdownDivider} />

              <TouchableOpacity
                style={styles.logDropdownItem}
                onPress={openDailyCheckIn}
                activeOpacity={0.7}
              >
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#eff6ff', justifyContent: 'center', alignItems: 'center' }}>
                  <Ionicons name="happy-outline" size={16} color={MedicalColors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logDropdownTitle}>Log Daily Check-In</Text>
                  <Text style={styles.logDropdownSub}>{latestFeeling ? 'Pre-filled from last entry' : 'How are you feeling?'}</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      {/* Tell doctor what's wrong — for patients who skipped onboarding */}
      {showIntakeBtn && primaryDoctor && (
        <TouchableOpacity style={styles.intakeBtn} onPress={() => setShowIntakeModal(true)}>
          <View style={styles.intakeBtnIcon}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color="#dc2626" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.intakeBtnTitle}>Tell your doctor what's wrong</Text>
            <Text style={styles.intakeBtnSub}>Let Dr. {primaryDoctor?.name} know your symptoms</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#dc2626" />
        </TouchableOpacity>
      )}

      {/* New booking banner */}
      {newBookingDoctor && (
        <View style={styles.bookingBanner}>
          <View style={styles.bookingBannerAvatar}>
            <Text style={styles.bookingBannerAvatarText}>
              {(newBookingDoctor.doctorName || 'D')[0].toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.bookingBannerTitle}>
              Appointment booked with Dr. {newBookingDoctor.doctorName}
            </Text>
            {newBookingDoctor.date ? (
              <Text style={styles.bookingBannerSub}>
                {newBookingDoctor.date}{newBookingDoctor.time ? ' at ' + newBookingDoctor.time : ''} · Awaiting confirmation
              </Text>
            ) : null}
          </View>
          <View style={styles.bookingBannerBadge}>
            <Text style={styles.bookingBannerBadgeText}>Pending</Text>
          </View>
        </View>
      )}



      {/* Quick Stats */}
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Ionicons name="calendar-outline" size={24} color={MedicalColors.primary} />
          <Text style={styles.statNumber}>{upcomingAppointments.length}</Text>
          <Text style={styles.statLabel}>Upcoming</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="checkmark-circle-outline" size={24} color={MedicalColors.success} />
          <Text style={styles.statNumber}>{completedCount}</Text>
          <Text style={styles.statLabel}>Completed</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="document-text-outline" size={24} color={MedicalColors.accent} />
          <Text style={styles.statNumber}>{prescriptions.length}</Text>
          <Text style={styles.statLabel}>Prescriptions</Text>
        </View>
      </View>

      {/* Appointments calendar — the home screen had no calendar at all, so a
          patient could not see their scheduled dates without opening another
          screen. Marks any day that has an appointment, same as the therapy
          client home. */}
      <Text style={styles.sectionTitle}>My appointments calendar</Text>
      <View style={styles.calCard}>
        <View style={styles.calNav}>
          <TouchableOpacity
            onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1))}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={22} color={MedicalColors.text} />
          </TouchableOpacity>
          <Text style={styles.calMonthTitle}>
            {calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
          <TouchableOpacity
            onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))}
            hitSlop={8}
          >
            <Ionicons name="chevron-forward" size={22} color={MedicalColors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.calWeekRow}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <Text key={d} style={styles.calWeekLabel}>{d}</Text>
          ))}
        </View>

        <View style={styles.calGrid}>
          {getCalendarDays(calendarMonth).map((day, i) => {
            const key = ymdLocal(day);
            const booked = appointmentDates.has(key);
            const inMonth = day.getMonth() === calendarMonth.getMonth();
            const today = ymdLocal(new Date()) === key;
            const past = key < ymdLocal(new Date());
            return (
              <TouchableOpacity
                key={i}
                activeOpacity={0.7}
                onPress={() => {
                  // A booked day shows its appointment; a free day from today on opens the
                  // booking form on that date — as on the therapist home.
                  if (!booked && past) { Alert.alert('Invalid date', 'You cannot book appointments in the past.'); return; }
                  navigation.navigate('MedicalAppointments', { focusDate: key });
                }}
                accessibilityLabel={booked ? 'View this appointment' : 'Book an appointment on this day'}
                style={[
                  styles.calDay,
                  today && styles.calDayToday,
                  booked && styles.calDayBooked,
                ]}
              >
                <Text style={[
                  styles.calDayNum,
                  !inMonth && styles.calDayNumOther,
                  booked && styles.calDayNumBooked,
                ]}>
                  {day.getDate()}
                </Text>
                {booked ? <View style={styles.calDot} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.calLegend}>
          {appointmentDates.size > 0
            ? 'Highlighted days have an appointment. Tap a free day to book.'
            : 'No appointments yet — tap a day to book one.'}
        </Text>
      </View>

      {/* Charts Section */}
    

      {/* Recent Activity */}
      {recentActivity.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Recent Activity</Text>
          <View style={styles.activityCard}>
            {recentActivity.map((item, idx) => (
              <View
                key={item.id}
                style={[styles.activityRow, idx < recentActivity.length - 1 && styles.activityRowBorder]}
              >
                <View style={[styles.activityIcon, { backgroundColor: item.iconBg }]}>
                  <Ionicons name={item.icon} size={18} color={item.iconColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.activityTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.activitySub} numberOfLines={1}>{item.subtitle}</Text>
                </View>
                {item.type === 'appointment' && (
                  <View style={[styles.activityBadge, { backgroundColor: getStatusColor(item.status) + '20' }]}>
                    <Text style={[styles.activityBadgeText, { color: getStatusColor(item.status) }]}>
                      {item.status ? item.status.charAt(0).toUpperCase() + item.status.slice(1) : 'Pending'}
                    </Text>
                  </View>
                )}
                {item.type === 'prescription' && (
                  <View style={[styles.activityBadge, { backgroundColor: '#f0fdf4' }]}>
                    <Text style={[styles.activityBadgeText, { color: '#059669' }]}>Active</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        </>
      )}

      {/* Upcoming Appointments */}
      <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Upcoming Appointments</Text>
      {upcomingAppointments.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="Calendar" tone="sky" size={32} /></View>
          <Text style={styles.emptyText}>No upcoming appointments</Text>
          {primaryDoctor ? (
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => navigation.navigate('MedicalAppointments')}
            >
              <Text style={styles.emptyButtonText}>Book Appointment</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => navigation.getParent()?.navigate('DoctorSearch')}
            >
              <Text style={styles.emptyButtonText}>Find a Doctor</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        upcomingAppointments.slice(0, 3).map((appt) => (
          <View key={appt.id} style={styles.appointmentCard}>
            <View style={styles.apptLeft}>
              <View style={styles.apptAvatar}>
                <Text style={styles.apptAvatarText}>
                  {(appt.doctorName || 'D')[0].toUpperCase()}
                </Text>
              </View>
              <View>
                <Text style={styles.apptDoctorName}>Dr. {appt.doctorName}</Text>
                <Text style={styles.apptSpecialty}>{appt.doctorSpecialization || 'Doctor'}</Text>
                <View style={styles.apptDateTime}>
                  <Ionicons name="calendar-outline" size={13} color={MedicalColors.textSecondary} />
                  <Text style={styles.apptDateText}>{appt.date}</Text>
                  <Ionicons name="time-outline" size={13} color={MedicalColors.textSecondary} />
                  <Text style={styles.apptDateText}>{appt.time}</Text>
                </View>
              </View>
            </View>
            <View style={[styles.apptStatusBadge, { backgroundColor: getStatusColor(appt.status) + '20' }]}>
              <Text style={[styles.apptStatusText, { color: getStatusColor(appt.status) }]}>
                {(appt.status || 'pending').charAt(0).toUpperCase() + (appt.status || 'pending').slice(1)}
              </Text>
            </View>
          </View>
        ))
      )}
  {appointments.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { marginTop: 8 }]}>Health Overview</Text>

          {/* Line Chart — monthly appointment frequency */}
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Appointments (Last 6 Months)</Text>
            <LineChart
              data={{
                labels: monthlyData.labels,
                datasets: [{ data: monthlyData.data.length > 0 ? monthlyData.data : [0] }],
              }}
              width={SCREEN_WIDTH - 32}
              height={180}
              chartConfig={{
                backgroundColor: MedicalColors.surface,
                backgroundGradientFrom: MedicalColors.surface,
                backgroundGradientTo: MedicalColors.surface,
                decimalPlaces: 0,
                color: (opacity = 1) => `rgba(30, 107, 184, ${opacity})`,
                labelColor: () => MedicalColors.textSecondary,
                style: { borderRadius: 12 },
                propsForDots: { r: '4', strokeWidth: '2', stroke: MedicalColors.primary },
              }}
              bezier
              style={styles.chart}
            />
          </View>

          {/* Pie Chart — appointment status breakdown */}
          {pieData.length > 0 && (
            <View style={styles.chartCard}>
              <Text style={styles.chartTitle}>Appointment Status Breakdown</Text>
              <PieChart
                data={pieData}
                width={SCREEN_WIDTH - 32}
                height={180}
                chartConfig={{
                  color: (opacity = 1) => `rgba(0,0,0,${opacity})`,
                }}
                accessor="population"
                backgroundColor="transparent"
                paddingLeft="16"
                absolute
              />
            </View>
          )}
        </>
      )}
      {/* Shared FAQ (backend /api/v1/faq) — same answers as the website. */}
      <FaqSection compact audience="patient" />
      {/* Weather: the last card on the page. */}
      {/* Full width: squeezed into half the row it
          wrapped the temperature and condition one letter per line. */}
      <WeatherCardMobile profile={locationProfile} />
      <View style={{ height: 32 }} />
    </ScrollView>

    {/* Intake Modal — Tell doctor what's wrong */}
    <Modal visible={showIntakeModal} transparent animationType="slide" onRequestClose={() => setShowIntakeModal(false)}>
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
      >
        <View style={[styles.modalCard, { height: '88%' }]}>
          {/* Fixed header */}
          <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            <Ionicons name="chatbubble-ellipses" size={20} color="#dc2626" />
            <Text style={styles.modalTitle}>Tell Your Doctor What's Wrong</Text>
            <TouchableOpacity onPress={() => setShowIntakeModal(false)} style={{ marginLeft: 'auto' }}>
              <Ionicons name="close" size={22} color="#64748b" />
            </TouchableOpacity>
          </View>
          <Text style={[styles.modalSub, { flexShrink: 0 }]}>Describe your symptoms so Dr. {primaryDoctor?.name} can prepare for your visit.</Text>

          {/* Scrollable fields */}
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {[
              { key: 'complaint', label: 'Main Complaint *', placeholder: 'e.g. Chest pain, headache, fatigue...', multiline: true },
              { key: 'duration', label: 'How long?', placeholder: 'e.g. 3 days, 2 weeks...' },
              { key: 'severity', label: 'Severity (1–10)', placeholder: 'e.g. 7', keyboardType: 'numeric' },
              { key: 'symptoms', label: 'Other Symptoms', placeholder: 'e.g. Nausea, dizziness...', multiline: true },
              { key: 'notes', label: 'Additional Notes', placeholder: 'Anything else your doctor should know...', multiline: true },
            ].map(f => (
              <View key={f.key} style={{ marginBottom: 12 }}>
                <Text style={styles.modalFieldLabel}>{f.label}</Text>
                <TextInput
                  style={[styles.modalInput, f.multiline && { minHeight: 70, textAlignVertical: 'top' }]}
                  value={intakeForm[f.key]}
                  onChangeText={v => setIntakeForm(p => ({ ...p, [f.key]: v }))}
                  placeholder={f.placeholder}
                  placeholderTextColor="#94a3b8"
                  multiline={f.multiline}
                  keyboardType={f.keyboardType || 'default'}
                />
              </View>
            ))}
            <View style={{ height: 8 }} />
          </ScrollView>

          {/* Fixed submit button */}
          <TouchableOpacity
            style={[styles.modalSubmitBtn, { marginTop: 12, flex: 0 }, submittingIntake && { opacity: 0.6 }]}
            onPress={submitIntake}
            disabled={submittingIntake}
          >
            {submittingIntake ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalSubmitText}>Submit to Doctor</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>

    {/* Vitals Modal */}
    <Modal visible={showVitalsModal} transparent animationType="slide" onRequestClose={() => setShowVitalsModal(false)}>
      <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}>
        <View style={[styles.modalCard, { height: '88%' }]}>
          <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Ionicons name="pulse" size={20} color="#dc2626" />
            <Text style={[styles.modalTitle, { color: '#dc2626' }]}>  Log Vitals</Text>
            <TouchableOpacity onPress={() => setShowVitalsModal(false)} style={{ marginLeft: 'auto' }}>
              <Ionicons name="close" size={22} color="#64748b" />
            </TouchableOpacity>
          </View>
          <Text style={[styles.modalSub, { flexShrink: 0 }]}>Your readings will be shared with your doctor.</Text>

          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Blood Pressure */}
            <Text style={[styles.modalFieldLabel, { marginTop: 10, color: '#dc2626', fontWeight: '700' }]}>Blood Pressure</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalFieldLabel}>Systolic (mmHg)</Text>
                <TextInput style={styles.modalInput} placeholder="120" placeholderTextColor="#94a3b8" keyboardType="numeric" value={vitalsForm.bpSystolic} onChangeText={v => setVitalsForm(p => ({ ...p, bpSystolic: v }))} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalFieldLabel}>Diastolic (mmHg)</Text>
                <TextInput style={styles.modalInput} placeholder="80" placeholderTextColor="#94a3b8" keyboardType="numeric" value={vitalsForm.bpDiastolic} onChangeText={v => setVitalsForm(p => ({ ...p, bpDiastolic: v }))} />
              </View>
            </View>

            <Text style={styles.modalFieldLabel}>Heart Rate (bpm)</Text>
            <TextInput style={styles.modalInput} placeholder="72" placeholderTextColor="#94a3b8" keyboardType="numeric" value={vitalsForm.heartRate} onChangeText={v => setVitalsForm(p => ({ ...p, heartRate: v }))} />

            <Text style={styles.modalFieldLabel}>Respiratory Rate (breaths/min)</Text>
            <TextInput style={styles.modalInput} placeholder="16" placeholderTextColor="#94a3b8" keyboardType="numeric" value={vitalsForm.respiratoryRate} onChangeText={v => setVitalsForm(p => ({ ...p, respiratoryRate: v }))} />

            <Text style={styles.modalFieldLabel}>Oxygen Saturation / SpO2 (%)</Text>
            <TextInput style={styles.modalInput} placeholder="98" placeholderTextColor="#94a3b8" keyboardType="numeric" value={vitalsForm.spo2} onChangeText={v => setVitalsForm(p => ({ ...p, spo2: v }))} />

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
              <Text style={styles.modalFieldLabel}>Temperature</Text>
              <View style={{ flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden' }}>
                {['C', 'F'].map(u => (
                  <TouchableOpacity key={u} style={[{ paddingVertical: 4, paddingHorizontal: 12 }, vitalsForm.tempUnit === u && { backgroundColor: '#dc2626' }]} onPress={() => setVitalsForm(p => ({ ...p, tempUnit: u }))}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: vitalsForm.tempUnit === u ? '#fff' : '#94a3b8' }}>°{u}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <TextInput style={styles.modalInput} placeholder={vitalsForm.tempUnit === 'C' ? '37.2' : '98.9'} placeholderTextColor="#94a3b8" keyboardType="decimal-pad" value={vitalsForm.temperature} onChangeText={v => setVitalsForm(p => ({ ...p, temperature: v }))} />
            <View style={{ height: 8 }} />
          </ScrollView>

          <TouchableOpacity style={[styles.modalSubmitBtn, { backgroundColor: '#dc2626', marginTop: 12, flex: 0 }, submittingVitals && { opacity: 0.6 }]} onPress={submitVitals} disabled={submittingVitals}>
            {submittingVitals ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalSubmitText}>Save Vitals</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>

    {/* Daily Feeling Modal */}
    <Modal visible={showFeelingModal} transparent animationType="slide" onRequestClose={dismissFeelingModal}>
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
      >
        <View style={[styles.modalCard, { height: '90%' }]}>
          {/* Fixed header */}
          <View style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Ionicons name="happy-outline" size={20} color={MedicalColors.primary} />
            <Text style={styles.modalTitle}>Daily Check-In</Text>
            <TouchableOpacity onPress={dismissFeelingModal} style={{ marginLeft: 'auto' }}>
              <Ionicons name="close" size={22} color="#64748b" />
            </TouchableOpacity>
          </View>
          <Text style={[styles.modalSub, { flexShrink: 0 }]}>
            {latestFeeling ? 'Pre-filled from your last check-in — update and submit a new entry.' : 'Tell your doctor how you\'re feeling today.'}
          </Text>

          {/* Scrollable fields */}
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Mood selector */}
            <Text style={styles.modalFieldLabel}>How are you feeling? *</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {['Great', 'Good', 'Okay', 'Poor', 'Bad'].map(m => (
                <TouchableOpacity
                  key={m}
                  style={[styles.moodChip, feelingForm.mood === m && styles.moodChipActive]}
                  onPress={() => setFeelingForm(p => ({ ...p, mood: m }))}
                >
                  <Text style={[styles.moodChipText, feelingForm.mood === m && styles.moodChipTextActive]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {[
              { key: 'painLevel', label: 'Pain Level (0–10)', placeholder: '0 = no pain, 10 = severe', keyboardType: 'numeric' },
              { key: 'symptoms', label: 'Symptoms Today', placeholder: 'e.g. Headache, nausea (comma-separated)' },
              { key: 'medications', label: 'Medications Taken Today', placeholder: 'e.g. Amoxicillin 500mg' },
              { key: 'notes', label: 'Additional Notes', placeholder: 'Any other concerns for your doctor...', multiline: true },
            ].map(f => (
              <View key={f.key} style={{ marginBottom: 10 }}>
                <Text style={styles.modalFieldLabel}>{f.label}</Text>
                <TextInput
                  style={[styles.modalInput, f.multiline && { minHeight: 60, textAlignVertical: 'top' }]}
                  value={feelingForm[f.key]}
                  onChangeText={v => setFeelingForm(p => ({ ...p, [f.key]: v }))}
                  placeholder={f.placeholder}
                  placeholderTextColor="#94a3b8"
                  multiline={f.multiline}
                  keyboardType={f.keyboardType || 'default'}
                />
              </View>
            ))}
            <View style={{ height: 8 }} />
          </ScrollView>

          {/* Fixed action buttons */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <TouchableOpacity style={[styles.modalSkipBtn]} onPress={dismissFeelingModal}>
              <Text style={styles.modalSkipText}>Skip for Now</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalSubmitBtn, { flex: 2 }, submittingFeeling && { opacity: 0.6 }]}
              onPress={submitFeeling}
              disabled={submittingFeeling}
            >
              {submittingFeeling ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalSubmitText}>Submit Check-In</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
      <AiAssistantFab careService="medical" wakeWord />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: MedicalColors.background,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: MedicalColors.background,
  },

  /* Welcome */
  // Equal split: the greeting takes half, the artwork the other half.
  // Stays in the blue half: text and the button never run onto the photo.
  welcomeCopy: { flexBasis: '50%', maxWidth: '50%', minWidth: 0, paddingRight: 10 },

  // ── Location + weather, one card ──
  metaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e4e7ee',
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginHorizontal: 16,
    marginBottom: 14,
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

  welcomeCard: {
    // Clips the hero artwork to the card's rounded corners — an
    // absolutely positioned child is not clipped by borderRadius alone.
    overflow: 'hidden',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: MedicalColors.primary,
    borderRadius: 16,
    padding: 20,
    minHeight: 185,
    marginBottom: 14,
  },
  welcomeGreeting: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  welcomeSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
  },
  welcomeAvatar: {
    width: 54, height: 54, borderRadius: 27,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)',
  },
  welcomeAvatarPlaceholder: {
    width: 54, height: 54, borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,0.25)',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)',
  },
  welcomeAvatarInitials: { fontSize: 20, fontWeight: '800', color: '#fff' },
  statusBadgeWelcome: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  statusBadgeDischarged: {
    backgroundColor: 'rgba(254,226,226,0.95)',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16a34a',
  },
  // Solid white on the blue: the see-through version vanished into the photo.
  findDoctorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#0b2a5c',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  findDoctorText: {
    color: '#1d4ed8',
    fontSize: 14,
    fontWeight: '800',
  },

  /* Find Doctor Banner */
  findDoctorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#eff6ff',
    borderWidth: 1.5,
    borderColor: '#bfdbfe',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  fdbIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  fdbTitle: {
    fontWeight: '700',
    color: '#1e3a5f',
    fontSize: 14,
    marginBottom: 3,
  },
  fdbSub: {
    fontSize: 12,
    color: '#3b82f6',
    lineHeight: 17,
  },

  /* Booking Banner */
  bookingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#eff6ff',
    borderWidth: 1.5,
    borderColor: '#bfdbfe',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  bookingBannerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: MedicalColors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  bookingBannerAvatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  bookingBannerTitle: {
    fontWeight: '700',
    color: '#1e3a5f',
    fontSize: 14,
    marginBottom: 2,
  },
  bookingBannerSub: {
    fontSize: 12,
    color: '#2563eb',
  },
  bookingBannerBadge: {
    backgroundColor: '#dbeafe',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  bookingBannerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1d4ed8',
  },

  /* Your Doctor Card */
  yourDoctorCard: {
    backgroundColor: MedicalColors.primary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
  },
  ydLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  ydLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.65)',
  },
  ydBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ydAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  ydAvatarText: {
    fontSize: 20,
    fontWeight: '800',
    color: 'white',
  },
  ydName: {
    fontSize: 16,
    fontWeight: '700',
    color: 'white',
    marginBottom: 2,
  },
  ydSpec: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
  },
  ydActions: {
    gap: 6,
    alignItems: 'flex-end',
  },
  ydBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  ydBtnPrimaryText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '700',
  },
  ydBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  ydBtnOutlineText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
  },

  /* Stats */
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    backgroundColor: MedicalColors.surface,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: MedicalColors.border,
  },
  statNumber: {
    fontSize: 22,
    fontWeight: '700',
    color: MedicalColors.text,
    marginTop: 6,
  },
  statLabel: {
    fontSize: 11,
    color: MedicalColors.textSecondary,
    marginTop: 2,
  },

  /* Section title */
  calCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 14,
    marginHorizontal: 16, marginBottom: 20,
    borderWidth: 1, borderColor: '#e2e8f0',
  },
  calNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  calMonthTitle: { fontSize: 15, fontWeight: '700', color: MedicalColors.text },
  calWeekRow: { flexDirection: 'row' },
  calWeekLabel: {
    width: `${100 / 7}%`, textAlign: 'center',
    fontSize: 11, fontWeight: '600', color: '#94a3b8', marginBottom: 4,
  },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calDay: {
    width: `${100 / 7}%`, aspectRatio: 1,
    alignItems: 'center', justifyContent: 'center', borderRadius: 8,
  },
  calDayToday: { borderWidth: 1, borderColor: MedicalColors.primary },
  calDayBooked: { backgroundColor: MedicalColors.primary },
  calDayNum: { fontSize: 13, color: MedicalColors.text },
  calDayNumOther: { color: '#cbd5e1' },
  calDayNumBooked: { color: '#fff', fontWeight: '700' },
  calDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#fff', marginTop: 2 },
  calLegend: { fontSize: 11, color: '#94a3b8', textAlign: 'center', marginTop: 10 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: MedicalColors.text,
    marginBottom: 12,
  },

  /* Quick Actions */
  quickActionsCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickBtn: {
    width: '48%',
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#edf2f7',
  },
  quickBtnPrimary: {
    borderColor: '#dfeafc',
    backgroundColor: '#ffffff',
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.04)',
  },
  quickLabel: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    letterSpacing: 0.1,
    flexShrink: 1,
  },

  /* Charts */
  chartCard: {
    backgroundColor: MedicalColors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: MedicalColors.border,
  },
  chartTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: MedicalColors.textSecondary,
    marginBottom: 12,
  },
  chart: {
    borderRadius: 10,
  },

  /* Recent Activity */
  activityCard: {
    backgroundColor: MedicalColors.surface,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: MedicalColors.border,
    overflow: 'hidden',
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
  },
  activityRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: MedicalColors.border,
  },
  activityIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: MedicalColors.text,
    marginBottom: 2,
  },
  activitySub: {
    fontSize: 11,
    color: MedicalColors.textSecondary,
  },
  activityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  activityBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },

  /* Empty */
  emptyCard: {
    backgroundColor: MedicalColors.surface,
    borderRadius: 14,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: MedicalColors.border,
  },
  emptyText: {
    fontSize: 14,
    color: MedicalColors.textSecondary,
    marginTop: 12,
    marginBottom: 16,
  },
  emptyButton: {
    backgroundColor: MedicalColors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },

  /* Appointment Cards */
  appointmentCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: MedicalColors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: MedicalColors.border,
  },
  apptLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  apptAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: MedicalColors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  apptAvatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: MedicalColors.primary,
  },
  apptDoctorName: {
    fontSize: 15,
    fontWeight: '600',
    color: MedicalColors.text,
  },
  apptSpecialty: {
    fontSize: 12,
    color: MedicalColors.textSecondary,
    marginBottom: 4,
  },
  apptDateTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  apptDateText: {
    fontSize: 12,
    color: MedicalColors.textSecondary,
    marginRight: 6,
  },
  apptStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  apptStatusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  // Intake button
  vitalsBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#dc2626', borderRadius: 14, padding: 14, marginBottom: 12,
  },
  vitalsBtnIcon: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
  },
  vitalsBtnTitle: { fontSize: 14, fontWeight: '700', color: '#fff' },
  vitalsBtnSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },

  /* View / Edit on the "vitals logged" card */
  vitalsMiniBtn: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
    borderWidth: 1.5, borderColor: '#16a34a', backgroundColor: '#fff',
  },
  vitalsMiniBtnSolid: { backgroundColor: '#16a34a' },
  vitalsMiniBtnText: { fontSize: 11, fontWeight: '700', color: '#16a34a' },

  /* Daily check-in history card */
  checkInCard: {
    backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0',
    marginHorizontal: 16, marginBottom: 12, paddingHorizontal: 14, paddingVertical: 12,
  },
  checkInHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  checkInTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: '#0f172a' },
  checkInAction: { fontSize: 12, fontWeight: '700', color: '#2563eb' },
  checkInRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  checkInMoodChip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, minWidth: 54, alignItems: 'center' },
  checkInMoodText: { fontSize: 11, fontWeight: '800', color: '#0f172a' },
  checkInMeta: { fontSize: 12, color: '#475569' },
  checkInNotes: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  checkInDate: { fontSize: 11, color: '#94a3b8' },
  intakeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12,
    borderWidth: 1.5, borderColor: '#fca5a5',
  },
  intakeBtnIcon: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff1f2',
    justifyContent: 'center', alignItems: 'center',
  },
  intakeBtnTitle: { fontSize: 14, fontWeight: '700', color: '#dc2626' },
  intakeBtnSub: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '90%' },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b', marginLeft: 8 },
  modalSub: { fontSize: 13, color: '#64748b', marginBottom: 16, lineHeight: 18 },
  modalFieldLabel: { fontSize: 12, fontWeight: '600', color: '#475569', marginBottom: 5 },
  modalInput: {
    backgroundColor: '#f8fafc', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 14, color: '#1e293b', borderWidth: 1, borderColor: '#e2e8f0',
  },
  modalSubmitBtn: {
    flex: 1, backgroundColor: MedicalColors.primary, borderRadius: 12,
    paddingVertical: 13, alignItems: 'center',
  },
  modalSubmitText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  modalSkipBtn: {
    flex: 1, backgroundColor: '#f1f5f9', borderRadius: 12,
    paddingVertical: 13, alignItems: 'center',
  },
  modalSkipText: { color: '#64748b', fontSize: 14, fontWeight: '600' },
  // Mood chips
  moodChip: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
    backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0',
  },
  moodChipActive: { backgroundColor: MedicalColors.primary, borderColor: MedicalColors.primary },
  moodChipText: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  moodChipTextActive: { color: '#fff' },

  // Quick log "+" button + dropdown
  plusLogBtn: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: '#dc2626',
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#dc2626', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35, shadowRadius: 8, elevation: 6,
  },
  logDropdown: {
    position: 'absolute',
    top: 52,
    right: 0,
    width: 210,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
    overflow: 'hidden',
    zIndex: 200,
  },
  logDropdownItem: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  logDropdownTitle: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  logDropdownSub: { fontSize: 11, color: '#94a3b8', marginTop: 1 },
  logDropdownDivider: { height: 1, backgroundColor: '#f1f5f9', marginHorizontal: 14 },
});

export default MedicalHomeScreen;
