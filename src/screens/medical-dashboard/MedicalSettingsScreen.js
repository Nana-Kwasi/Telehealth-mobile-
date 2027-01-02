import { coordinate } from '../../utils/coordinate';
import QuestionnaireAnswersMobile from '../../components/QuestionnaireAnswersMobile';
import DateField from '../../components/provider/DateField';
import TwoFactorChannelPicker from '../../components/TwoFactorChannelPicker';
import PhoneForSmsMobile from '../../components/PhoneForSmsMobile';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity,
  Alert, Switch, ActivityIndicator, Share, Modal, Platform, KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, getStoredUserId, clearSession } from '../../services/apiClient';
import { announceTypedLocation } from '../../services/liveLocation';
import { MedicalColors } from '../../constants/colors';
import UserAvatar from '../../components/common/UserAvatar';
import { pickAndUploadAvatar, avatarUrlOf } from '../../utils/profileImage';
import useAddressAutofillMobile from '../../hooks/useAddressAutofillMobile';
import { wipeLocalData } from '../../services/authService';
import { enableBiometricLogin, disableBiometricLogin, biometricCapability } from '../../services/biometricAuth';

import ConsentHistory from '../../components/ConsentHistory';
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const TABS = [
  { key: 'profile',   label: 'Profile',    icon: 'person-outline' },
  { key: 'security',  label: 'Security',   icon: 'shield-outline' },
  { key: 'emergency', label: 'Emergency',  icon: 'medkit-outline' },
  { key: 'billing',   label: 'Billing',    icon: 'card-outline' },
  { key: 'legal',     label: 'Legal',      icon: 'document-text-outline' },
  { key: 'discharge', label: 'Discharge',  icon: 'exit-outline', danger: true },
];

/**
 * One settings screen for medical patients AND therapy clients (variant
 * 'therapy'). The client screen was a separate, older layout that drifted —
 * fewer sections, and a security card rendered inside its tab strip — so
 * clients now get this screen with the medical-only parts swapped out.
 */
const VARIANTS = {
  medical: {
    who: 'doctor',
    tabs: TABS,
    quickLinks: ['InsuranceDetails', 'EmergencyContact', 'HealthRecords'],
    sharing: ['records', 'prescriptions', 'appointments', 'labResults'],
    billingScreen: 'MedicalBilling',
    dataSharingLabel: 'Doctor–Patient Data Sharing',
  },
  therapy: {
    who: 'therapist',
    // No Discharge: clients have no discharge-request flow (the endpoint is
    // patient-only). Therapy shows the intake answers instead.
    tabs: [
      TABS[0],
      { key: 'therapy', label: 'Therapy', icon: 'heart-outline' },
      ...TABS.slice(1).filter((t) => t.key !== 'discharge'),
    ],
    quickLinks: ['EmergencyContact'],
    sharing: ['records', 'appointments'],
    billingScreen: 'Billing',
    dataSharingLabel: 'Therapist–Client Data Sharing',
  },
};

const THERAPY_COLORS = { ...MedicalColors, primary: '#2f7d43', primaryDark: '#1d4a2c', primaryLight: '#e6f5ea' };

const QUICK_LINKS = {
  InsuranceDetails: { icon: 'shield-checkmark-outline', label: 'Insurance Details', color: '#1e6bb8' },
  EmergencyContact: { icon: 'call-outline', label: 'Emergency Contacts', color: '#ea580c' },
  HealthRecords: { icon: 'documents-outline', label: 'Health Records', color: '#059669' },
};

const SHARING = {
  records:       { label: 'Records',        icon: 'documents-outline', color: '#059669' },
  prescriptions: { label: 'Prescriptions',  icon: 'medkit-outline',    color: '#7c3aed' },
  appointments:  { label: 'Appointments',   icon: 'calendar-outline',  color: '#2563eb' },
  labResults:    { label: 'Lab Results',    icon: 'flask-outline',     color: '#d97706' },
};


const DEFAULT_PRIVACY = {
  dataSharing: { records: true, prescriptions: true, appointments: true, labResults: true },
  profileVisible: true,
};
const DEFAULT_SECURITY = { twoFAEnabled: false, biometricEnabled: false };
const DEFAULT_EMERGENCY = { medicalNotes: '', organDonor: false, preferredHospital: '', emergencyAccess: true };

export default function MedicalSettingsScreen({ navigation, variant = 'medical' }) {
  const V = VARIANTS[variant] || VARIANTS.medical;
  // Therapy clients get NessaHub green, not the medical blue.
  const therapy = variant === 'therapy';
  const C = therapy ? THERAPY_COLORS : MedicalColors;
  const s = useMemo(() => makeStyles(C), [C]);
  const [activeTab, setActiveTab] = useState('profile');
  const [therapyIntake, setTherapyIntake] = useState({});
  const [loading, setLoading] = useState(true);

  // Profile
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const changeAvatar = async () => {
    setAvatarBusy(true);
    try {
      const url = await pickAndUploadAvatar();
      if (url) setAvatarUrl(url);
    } catch (e) {
      Alert.alert('Could not update photo', e?.message || 'Please try again.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const [form, setForm] = useState({
    name: '', email: '', phone: '', dob: '', bloodType: '', allergies: '',
    country: '', city: '', area: '', region: '', street: '', ghanaDigitalAddress: '', latitude: null, longitude: null,
  });
  const [saving, setSaving] = useState(false);
  const { detectAddress, loading: locating, message: locationMsg } = useAddressAutofillMobile();

  // Security
  const [security, setSecurity] = useState(DEFAULT_SECURITY);
  const [privacy, setPrivacy] = useState(DEFAULT_PRIVACY);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current: '', next: '', confirm: '' });
  const [changingPwd, setChangingPwd] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletePwd, setDeletePwd] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Emergency
  const [emergency, setEmergency] = useState(DEFAULT_EMERGENCY);
  const [savingEmergency, setSavingEmergency] = useState(false);

  // Billing summary
  const [billingHistory, setBillingHistory] = useState([]);
  const [insuranceInfo, setInsuranceInfo] = useState(null);

  // Legal
  const [consentLogs, setConsentLogs] = useState([]);

  // Discharge
  const [dischargeForm, setDischargeForm] = useState({ reason: '', message: '', confirmed: false });
  const [submittingDischarge, setSubmittingDischarge] = useState(false);
  const [alreadyDischarged, setAlreadyDischarged] = useState(false);

  useEffect(() => { loadAll(); }, []);

  // The address as loaded, to tell a changed one from a save of something else.
  const addressOnFile = useRef(null);
  const loadAll = async () => {
    try {
      const uid = await getStoredUserId();
      if (!uid) return;
      const patData = await api(`/api/v1/patients/${uid}`).catch(() => null);
      if (variant === 'therapy') {
        // The signup questionnaire lives on the CLIENT profile (preferencesJson).
        const cp = await api(`/api/v1/clients/${uid}`).catch(() => null);
        try { setTherapyIntake(cp?.preferencesJson ? JSON.parse(cp.preferencesJson) || {} : {}); } catch { setTherapyIntake({}); }
      }
      // Seed the avatar from whichever record carries one so an already-saved
      // picture shows on open, not only after a fresh upload.
      const roleProfile = await api(`/api/v1/auth/mobile/resolve-role/${uid}`).catch(() => null);
      setAvatarUrl(avatarUrlOf(roleProfile?.profile) || avatarUrlOf(patData) || null);
      if (patData) {
        addressOnFile.current = { ...(patData.locationMeta || {}), ...Object.fromEntries(Object.entries(patData).filter(([, v]) => v != null)) };
        setForm(f => ({
          ...f,
          name: patData.name || '',
          email: patData.email || '',
          phone: patData.phone || '',
          dob: patData.dob || '',
          bloodType: patData.bloodType || '',
          allergies: patData.allergies || '',
          country: patData.country || patData.locationMeta?.country || '',
          city: patData.city || patData.locationMeta?.city || '',
          area: patData.area || patData.locationMeta?.area || '',
          region: patData.region || patData.locationMeta?.region || '',
          street: patData.street || patData.locationMeta?.street || '',
          ghanaDigitalAddress: patData.ghanaDigitalAddress || '',
          latitude: patData.latitude ?? null,
          longitude: patData.longitude ?? null,
        }));
        setSecurity(s => ({ ...s, ...(patData.security || {}) }));
        setPrivacy(p => ({ ...DEFAULT_PRIVACY, ...(patData.privacy || {}), dataSharing: { ...DEFAULT_PRIVACY.dataSharing, ...(patData.privacy?.dataSharing || {}) } }));
        setEmergency(e => ({ ...DEFAULT_EMERGENCY, ...(patData.emergency || {}) }));
        setConsentLogs(patData.legal?.consentLogs || []);
        setBillingHistory(patData.billingHistory || []);
        setInsuranceInfo(patData.insurance || null);
        if (patData.status === 'self-discharged') setAlreadyDischarged(true);
      }
    } catch (err) { console.error('Settings load error:', err); }
    finally { setLoading(false); }
  };

  // ── Profile ────────────────────────────────────────────────────────────────
  const saveProfile = async () => {
    setSaving(true);
    try {
      const uid = await getStoredUserId();
      const latitude = coordinate(form.latitude);
      const longitude = coordinate(form.longitude);
      await api(`/api/v1/patients/${uid}`, {
        method: 'PATCH',
        body: { name: form.name, phone: form.phone, dob: form.dob, bloodType: form.bloodType, allergies: form.allergies, country: form.country || null, city: form.city || null, area: form.area || null, region: form.region || null, street: form.street || null, ghanaDigitalAddress: form.ghanaDigitalAddress || null, latitude, longitude },
      });
      announceTypedLocation(form, addressOnFile.current).catch(() => {});
      addressOnFile.current = form;
      if (form.name) await AsyncStorage.setItem('userName', form.name);
      Alert.alert('Saved', 'Profile updated successfully.');
    } catch { Alert.alert('Error', 'Failed to save. Please try again.'); }
    finally { setSaving(false); }
  };

  const handleChangePassword = async () => {
    const { current, next, confirm } = pwdForm;
    if (!current || !next || !confirm) { Alert.alert('Error', 'Please fill all fields.'); return; }
    if (next.length < 8) { Alert.alert('Error', 'New password must be at least 8 characters.'); return; }
    if (next !== confirm) { Alert.alert('Error', 'New passwords do not match.'); return; }
    setChangingPwd(true);
    try {
      await api('/api/v1/auth/password-change', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setShowPwdModal(false);
      setPwdForm({ current: '', next: '', confirm: '' });
      Alert.alert('Success', 'Password changed successfully.');
    } catch (err) {
      Alert.alert('Error', err.message?.includes('incorrect') ? 'Current password is incorrect.' : 'Could not change password.');
    } finally { setChangingPwd(false); }
  };

  // ── Security & Privacy ─────────────────────────────────────────────────────
  /**
   * The authoritative 2FA state, from the auth service.
   *
   * The profile blob can disagree with it — an account whose 2FA was turned on
   * from another device, or before this toggle was wired — and the blob is not
   * what login consults.
   */
  useEffect(() => {
    let live = true;
    api('/api/v1/auth/2fa')
      .then((r) => { if (live && r) setSecurity(prev => ({ ...prev, twoFAEnabled: !!r.enabled })); })
      .catch(() => { /* leave whatever the profile had */ });
    return () => { live = false; };
  }, []);

  const saveSecurity = async (newSec, newPriv) => {
    setSavingSecurity(true);
    try {
      const uid = await getStoredUserId();
      await api(`/api/v1/patients/${uid}`, { method: 'PATCH', body: { security: newSec || security, privacy: newPriv || privacy } });
    } catch { Alert.alert('Error', 'Could not save settings.'); }
    finally { setSavingSecurity(false); }
  };

  const toggleSecurity = async (key) => {
    const nextValue = !security[key];
    const updated = { ...security, [key]: nextValue };
    setSecurity(updated);

    if (key === 'biometricEnabled') {
      try {
        const capability = await biometricCapability();
        if (!capability.available) {
          setSecurity(prev => ({ ...prev, [key]: false }));
          Alert.alert('Biometric Login', 'This device does not support Face ID or fingerprint sign-in.');
          return;
        }

        const refreshToken = await AsyncStorage.getItem('th.refreshToken');
        if (nextValue) {
          if (!refreshToken) {
            setSecurity(prev => ({ ...prev, [key]: false }));
            Alert.alert('Biometric Login', 'Please sign in once with your password before enabling biometric login.');
            return;
          }
          await enableBiometricLogin(refreshToken, await AsyncStorage.getItem('th.email'));
        } else {
          await disableBiometricLogin();
        }
      } catch (err) {
        setSecurity(prev => ({ ...prev, [key]: !nextValue }));
        Alert.alert('Biometric Login', 'Could not update biometric sign-in. Please try again.');
        return;
      }
    }

    // 2FA lives on `users.two_factor_enabled`, which is what the login path
    // reads. Writing it only into the patient profile blob — as this did —
    // meant the switch moved and sign-in was completely unaffected.
    if (key === 'twoFAEnabled') {
      try {
        await api('/api/v1/auth/2fa', { method: 'PUT', body: { enabled: nextValue } });
      } catch (err) {
        setSecurity(prev => ({ ...prev, [key]: !nextValue }));
        Alert.alert('Two-factor authentication',
          'Could not update two-factor authentication. Please try again.');
        return;
      }
    }

    await saveSecurity(updated, null);
    if (key === 'biometricEnabled' && nextValue) {
      Alert.alert('Biometric Login', 'Biometric login preference saved. On next launch, you\'ll be prompted to authenticate with Face ID / Fingerprint if your device supports it.');
    }
    if (key === 'twoFAEnabled' && nextValue) {
      Alert.alert('Two-factor authentication on',
        'From now on, signing in will ask for a 6-digit code. Choose below how it reaches you.');
    }
  };

  const toggleDataSharing = async (key) => {
    const newDs = { ...privacy.dataSharing, [key]: !privacy.dataSharing[key] };
    const newPrivacy = { ...privacy, dataSharing: newDs };
    setPrivacy(newPrivacy);
    await saveSecurity(null, newPrivacy);
    // Log the consent change
    const uid = await getStoredUserId();
    const log = { action: `dataSharing.${key} set to ${!privacy.dataSharing[key]}`, timestamp: new Date().toISOString() };
    const existing = consentLogs.slice(-49);
    const updated = [...existing, log];
    setConsentLogs(updated);
    api(`/api/v1/patients/${uid}`, { method: 'PATCH', body: { 'legal.consentLogs': updated } }).catch(() => {});
  };

  const signOutAllDevices = () => {
    Alert.alert('Sign Out All Devices', 'This will sign you out from all sessions. You\'ll need to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out All', style: 'destructive', onPress: async () => {
          // End every other device on the server, then this one.
          await api('/api/v1/auth/me/sessions/sign-out-others', { method: 'POST' }).catch(() => {});
          try { const { performLogout } = await import('../../services/authService'); await performLogout(); } catch { await clearSession(); }
          navigation.getParent()?.replace('Intent');
        }
      }
    ]);
  };

  const downloadMyData = async () => {
    try {
      const uid = await getStoredUserId();
      const [profile, appointments] = await Promise.all([
        api(`/api/v1/patients/${uid}`).catch(() => ({})),
        api(`/api/v1/medical/appointments/patient/${uid}`).catch(() => []),
      ]);
      const data = {
        exportedAt: new Date().toISOString(),
        profile: profile || {},
        appointments: appointments || [],
      };
      await Share.share({
        message: JSON.stringify(data, null, 2),
        title: 'My NessaHub Health Data',
      });
    } catch (err) {
      Alert.alert('Error', 'Could not export data. Please try again.');
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== 'DELETE') { Alert.alert('Error', 'Type DELETE to confirm.'); return; }
    if (!deletePwd) { Alert.alert('Error', 'Enter your password to confirm.'); return; }
    setDeleting(true);
    try {
      await api('/api/v1/auth/account/delete', { method: 'POST', body: { password: deletePwd } });
      await clearSession();
      navigation.getParent()?.replace('Intent');
    } catch (err) {
      Alert.alert('Error', err.message?.includes('password') ? 'Incorrect password.' : 'Could not delete account. Please try again.');
    } finally { setDeleting(false); }
  };

  // ── Emergency ──────────────────────────────────────────────────────────────
  const saveEmergency = async () => {
    setSavingEmergency(true);
    try {
      const uid = await getStoredUserId();
      await api(`/api/v1/patients/${uid}`, { method: 'PATCH', body: { emergency } });
      Alert.alert('Saved', 'Emergency information updated.');
    } catch { Alert.alert('Error', 'Failed to save.'); }
    finally { setSavingEmergency(false); }
  };

  // ── Legal ──────────────────────────────────────────────────────────────────

  // ── Self-Discharge ─────────────────────────────────────────────────────────
  const submitDischarge = async () => {
    if (!dischargeForm.reason.trim()) { Alert.alert('Required', 'Please provide a reason for leaving.'); return; }
    if (!dischargeForm.confirmed) { Alert.alert('Required', 'Please check the confirmation box.'); return; }
    setSubmittingDischarge(true);
    try {
      const uid = await getStoredUserId();
      const patData = await api(`/api/v1/patients/${uid}`).catch(() => ({}));

      await api(`/api/v1/patients/${uid}/discharge-requests`, {
        method: 'POST',
        body: {
          patientId: uid,
          patientName: patData.name || 'Patient',
          patientEmail: patData.email || '',
          patientPhone: patData.phone || '',
          patientDob: patData.dob || '',
          bloodType: patData.bloodType || '',
          allergies: patData.allergies || '',
          reason: dischargeForm.reason.trim(),
          message: dischargeForm.message.trim(),
          type: 'self',
          status: 'pending_review',
          patientProfile: { emergency: patData.emergency || {}, insurance: patData.insurance || {}, legal: patData.legal || {} },
        },
      });
      await api(`/api/v1/patients/${uid}`, {
        method: 'PATCH',
        body: { status: 'self-discharged', selfDischargeReason: dischargeForm.reason.trim(), selfDischargeMessage: dischargeForm.message.trim() },
      });

      setAlreadyDischarged(true);
      Alert.alert('Request Submitted', 'Your discharge request has been submitted. Your doctor has been notified. Thank you for using NessaHub.');
    } catch (err) {
      console.error('Discharge error:', err);
      Alert.alert('Error', 'Could not submit discharge request. Please try again.');
    } finally { setSubmittingDischarge(false); }
  };

  const handleLogout = async () => {
    Alert.alert('Log Out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: async () => { try { const { performLogout } = await import('../../services/authService'); await performLogout(); } catch { await clearSession(); await wipeLocalData(); } navigation.getParent()?.replace('Intent'); } }
    ]);
  };

  if (loading) {
    return <View style={s.centered}><ActivityIndicator size="large" color={C.primary} /></View>;
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View style={[s.root, therapy && { backgroundColor: '#f5f5f5' }]}>
      {/* Tab bar */}
      <ScrollView showsVerticalScrollIndicator={false} horizontal showsHorizontalScrollIndicator={false} style={s.tabBar} contentContainerStyle={s.tabBarContent}>
        {V.tabs.map(t => (
          <TouchableOpacity key={t.key} style={[s.tab, activeTab === t.key && (t.danger ? s.tabActiveDanger : s.tabActive)]} onPress={() => setActiveTab(t.key)}>
            <Ionicons name={t.icon} size={16} color={activeTab === t.key ? (t.danger ? '#dc2626' : C.primary) : '#94a3b8'} />
            <Text style={[s.tabText, activeTab === t.key && (t.danger ? s.tabTextDanger : s.tabTextActive)]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* The keyboard covered whatever was being typed into. iOS insets the
          scroll view; Android resizes the window (app.json default). */}
      <ScrollView style={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>

        {/* ═══ THERAPY TAB (clients) ═══ */}
        {activeTab === 'therapy' && (
          <QuestionnaireAnswersMobile
            answers={therapyIntake}
            accent={C.primary}
            title="Your therapy details"
            questionnaireOnly
            intro="Everything you answered in the therapy questionnaire. Ask your therapist to update anything that has changed."
          />
        )}

        {/* ═══ PROFILE TAB ═══ */}
        {activeTab === 'profile' && (
          <>
            <View style={s.avatarRow}>
              {/* Tap to set a profile picture — stored on the user record, so it
                  shows anywhere this person is rendered. */}
              <UserAvatar
                user={{ ...form, avatarUrl }}
                size={58}
                onPress={changeAvatar}
                backgroundColor={C.primary}
              />
              <View style={{ flex: 1 }}>
                <Text style={s.profileName}>{form.name || 'Patient'}</Text>
                <Text style={s.profileEmail}>{form.email}</Text>
                <TouchableOpacity onPress={changeAvatar} disabled={avatarBusy}>
                  <Text style={s.avatarAction}>
                    {avatarBusy ? 'Uploading…' : avatarUrl ? 'Change photo' : 'Add photo'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Personal Information</Text>
              {[
                { label: 'Full Name', key: 'name', placeholder: 'Your full name', autoCapitalize: 'words' },
                { label: 'Phone Number', key: 'phone', placeholder: '+233 20 000 0000', keyboardType: 'phone-pad' },
                { label: 'Date of Birth', key: 'dob' },
              ].map(({ label, key, ...opts }) => (
                <View key={key} style={s.fieldGroup}>
                  <Text style={s.label}>{label}</Text>
                  {key === 'dob'
                    ? <DateField style={{}} optional maximumDate={new Date()} placeholder="Choose date of birth" value={form.dob} onChange={v => setForm(f => ({ ...f, dob: v }))} />
                    : <TextInput style={s.input} value={form[key]} onChangeText={v => setForm(f => ({ ...f, [key]: v }))} placeholderTextColor={C.textLight} {...opts} />}
                </View>
              ))}
              <View style={s.fieldGroup}>
                <Text style={s.label}>Email (read-only)</Text>
                <TextInput style={[s.input, { backgroundColor: '#f8fafc', color: C.textSecondary }]} value={form.email} editable={false} />
              </View>
              {/* Verify the number texts go to (prescription codes, reminders).
                  Only a home-screen banner offered this before. */}
              <View style={{ marginBottom: 14 }}><PhoneForSmsMobile /></View>
              <TouchableOpacity
                style={[s.outlineBtn, { marginBottom: 10, alignSelf: 'flex-start', paddingHorizontal: 14 }]}
                onPress={() => detectAddress((loc) => {
                  setForm(f => ({
                    ...f,
                    country: loc.countryCode || f.country,
                    city: loc.city || f.city,
                    area: loc.area || f.area,
                    region: loc.region || f.region,
                    street: loc.street || f.street,
                    latitude: loc.latitude ?? f.latitude ?? null,
                    longitude: loc.longitude ?? f.longitude ?? null,
                  }));
                })}
                disabled={locating}
              >
                <Ionicons name="locate-outline" size={16} color={C.primary} />
                <Text style={{ color: C.primary, fontWeight: '700' }}>{locating ? 'Detecting location…' : 'Use current location'}</Text>
              </TouchableOpacity>
              {!!locationMsg && <Text style={{ color: '#64748b', fontSize: 12, marginBottom: 10 }}>{locationMsg}</Text>}
              {[
                { label: 'Country', key: 'country', placeholder: 'e.g. GH' },
                { label: 'City', key: 'city', placeholder: 'e.g. Accra' },
                { label: 'Area / Locality', key: 'area', placeholder: 'e.g. East Legon' },
                { label: 'Region / State', key: 'region', placeholder: 'e.g. Greater Accra' },
                { label: 'Street', key: 'street', placeholder: 'e.g. Liberation Road' },
                { label: 'Ghana Digital Address (optional)', key: 'ghanaDigitalAddress', placeholder: 'e.g. GA-123-4567' },
              ].map(({ label, key, placeholder }) => (
                <View key={key} style={s.fieldGroup}>
                  <Text style={s.label}>{label}</Text>
                  <TextInput style={s.input} value={String(form[key] || '')} onChangeText={v => setForm(f => ({ ...f, [key]: v }))} placeholder={placeholder} placeholderTextColor={C.textLight} />
                </View>
              ))}
            </View>

            {!therapy && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Health Information</Text>
                <Text style={s.label}>Blood Type</Text>
                <View style={s.chipRow}>
                  {BLOOD_TYPES.map(bt => (
                    <TouchableOpacity key={bt} style={[s.chip, form.bloodType === bt && s.chipSelected]} onPress={() => setForm(f => ({ ...f, bloodType: bt }))}>
                      <Text style={[s.chipText, form.bloodType === bt && s.chipTextSelected]}>{bt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={s.fieldGroup}>
                  <Text style={s.label}>Known Allergies</Text>
                  <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} value={form.allergies} onChangeText={v => setForm(f => ({ ...f, allergies: v }))} placeholder="e.g. Penicillin, Peanuts…" placeholderTextColor={C.textLight} multiline />
                </View>
              </View>
            )}

            <TouchableOpacity style={[s.btn, saving && { opacity: 0.65 }]} onPress={saveProfile} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : <><Ionicons name="checkmark-circle-outline" size={18} color="#fff" /><Text style={s.btnText}>Save Changes</Text></>}
            </TouchableOpacity>

            <TouchableOpacity style={s.rowLink} onPress={() => setShowPwdModal(true)}>
              <View style={[s.rowIcon, { backgroundColor: C.primaryLight }]}><Ionicons name="lock-closed-outline" size={18} color="#2563eb" /></View>
              <Text style={s.rowLinkText}>Change Password</Text>
              <Ionicons name="chevron-forward" size={16} color="#94a3b8" style={{ marginLeft: 'auto' }} />
            </TouchableOpacity>

            {V.quickLinks.map((screen) => ({ ...QUICK_LINKS[screen], screen })).map(({ icon, label, color, screen }) => (
              <TouchableOpacity key={screen} style={s.rowLink} onPress={() => navigation.getParent()?.navigate(screen)}>
                <View style={[s.rowIcon, { backgroundColor: color + '18' }]}><Ionicons name={icon} size={18} color={color} /></View>
                <Text style={s.rowLinkText}>{label}</Text>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
            ))}

            <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
              <Ionicons name="log-out-outline" size={20} color="#dc2626" />
              <Text style={s.logoutText}>Log Out</Text>
            </TouchableOpacity>
          </>
        )}

        {/* ═══ SECURITY & PRIVACY TAB ═══ */}
        {activeTab === 'security' && (
          <>
            <View style={s.card}>
              <Text style={s.cardTitle}>Authentication</Text>
              {[
                { key: 'twoFAEnabled', icon: 'mail-unread-outline', label: 'Two-factor authentication', desc: 'Require a code when signing in', color: C.primary },
                { key: 'biometricEnabled', icon: 'finger-print-outline', label: 'Biometric Login', desc: 'Use Face ID or Fingerprint to sign in on this device', color: '#7c3aed' },
              ].map(({ key, icon, label, desc, color }) => (
                <View key={key} style={s.toggleRow}>
                  <View style={[s.rowIcon, { backgroundColor: color + '18' }]}><Ionicons name={icon} size={18} color={color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.toggleLabel}>{label}</Text>
                    <Text style={s.toggleDesc}>{desc}</Text>
                  </View>
                  <Switch value={security[key]} onValueChange={() => toggleSecurity(key)} trackColor={{ true: C.primary }} />
                </View>
              ))}
              {security.twoFAEnabled ? <TwoFactorChannelPicker accent={C.primary} /> : null}

              <TouchableOpacity style={s.rowLink} onPress={signOutAllDevices}>
                <View style={[s.rowIcon, { backgroundColor: '#fff7ed' }]}><Ionicons name="log-out-outline" size={18} color="#d97706" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.toggleLabel}>Sign Out All Devices</Text>
                  <Text style={s.toggleDesc}>End all active sessions immediately</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
              </TouchableOpacity>

              <TouchableOpacity style={s.rowLink} onPress={() => setShowPwdModal(true)}>
                <View style={[s.rowIcon, { backgroundColor: '#f0fdf4' }]}><Ionicons name="lock-closed-outline" size={18} color="#16a34a" /></View>
                <Text style={s.rowLinkText}>Change Password</Text>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Data Sharing Permissions</Text>
              <Text style={s.cardDesc}>Control what your {V.who} can access. Turning off a category hides it from your {V.who}'s view.</Text>
              {V.sharing.map((key) => ({ key, ...SHARING[key] })).map(({ key, label, icon, color }) => (
                <View key={key} style={s.toggleRow}>
                  <View style={[s.rowIcon, { backgroundColor: color + '18' }]}><Ionicons name={icon} size={18} color={color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.toggleLabel}>{label}</Text>
                    <Text style={s.toggleDesc}>{privacy.dataSharing[key] ? `Visible to your ${V.who}` : `Hidden from your ${V.who}`}</Text>
                  </View>
                  <Switch value={privacy.dataSharing[key]} onValueChange={() => toggleDataSharing(key)} trackColor={{ true: C.primary }} />
                </View>
              ))}
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Privacy</Text>
              <View style={s.toggleRow}>
                <View style={[s.rowIcon, { backgroundColor: '#f0fdf4' }]}><Ionicons name="eye-outline" size={18} color="#059669" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.toggleLabel}>Profile Visibility</Text>
                  <Text style={s.toggleDesc}>{`Allow your profile to be visible to your assigned ${V.who}`}</Text>
                </View>
                <Switch value={privacy.profileVisible} onValueChange={async () => {
                  const updated = { ...privacy, profileVisible: !privacy.profileVisible };
                  setPrivacy(updated);
                  await saveSecurity(null, updated);
                }} trackColor={{ true: C.primary }} />
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Your Data (GDPR)</Text>
              <TouchableOpacity style={s.rowLink} onPress={downloadMyData}>
                <View style={[s.rowIcon, { backgroundColor: C.primaryLight }]}><Ionicons name="download-outline" size={18} color="#2563eb" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.toggleLabel}>Download My Data</Text>
                  <Text style={s.toggleDesc}>Export all your health data as a JSON file</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <View style={[s.card, { borderColor: '#fecaca', borderWidth: 1.5 }]}>
              <Text style={[s.cardTitle, { color: '#dc2626' }]}>Danger Zone</Text>
              <TouchableOpacity style={s.deleteBtn} onPress={() => setShowDeleteModal(true)}>
                <Ionicons name="trash-outline" size={18} color="#dc2626" />
                <Text style={s.deleteBtnText}>Delete My Account</Text>
              </TouchableOpacity>
              <Text style={s.cardDesc}>This action is permanent. All your data will be removed.</Text>
            </View>
          </>
        )}

        {/* ═══ EMERGENCY & CRITICAL CARE TAB ═══ */}
        {activeTab === 'emergency' && (
          <>
            <View style={s.infoBanner}>
              <Ionicons name="warning-outline" size={18} color="#d97706" />
              <Text style={s.infoBannerText}>
                {therapy
                  ? 'If you are in danger or thinking of harming yourself, call 112 now. Keep an emergency contact here so your therapist can reach someone if you are at risk.'
                  : 'This information is shared with emergency responders and your care team when emergency access is enabled.'}
              </Text>
            </View>

            {!therapy && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Emergency Medical Notes</Text>
                <Text style={s.cardDesc}>Critical conditions doctors must know immediately (e.g., Asthmatic, Epileptic, Diabetic).</Text>
                <TextInput
                  style={[s.input, { minHeight: 90, textAlignVertical: 'top', marginTop: 8 }]}
                  value={emergency.medicalNotes}
                  onChangeText={v => setEmergency(e => ({ ...e, medicalNotes: v }))}
                  placeholder="e.g., Asthmatic — uses Ventolin. Epileptic — seizure protocol applies. Allergic to Penicillin."
                  placeholderTextColor={C.textLight}
                  multiline
                />
              </View>
            )}

            {!therapy && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Critical Status</Text>
                <View style={s.toggleRow}>
                  <View style={[s.rowIcon, { backgroundColor: '#fef2f2' }]}><Ionicons name="heart-outline" size={18} color="#dc2626" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.toggleLabel}>Organ Donor</Text>
                    <Text style={s.toggleDesc}>Mark yourself as a registered organ donor</Text>
                  </View>
                  <Switch value={emergency.organDonor} onValueChange={() => setEmergency(e => ({ ...e, organDonor: !e.organDonor }))} trackColor={{ true: '#dc2626' }} />
                </View>
                <View style={s.toggleRow}>
                  <View style={[s.rowIcon, { backgroundColor: '#f0fdf4' }]}><Ionicons name="shield-checkmark-outline" size={18} color="#16a34a" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.toggleLabel}>Emergency Doctor Access</Text>
                    <Text style={s.toggleDesc}>Allow any doctor to view your profile in life-threatening emergencies</Text>
                  </View>
                  <Switch value={emergency.emergencyAccess} onValueChange={() => setEmergency(e => ({ ...e, emergencyAccess: !e.emergencyAccess }))} trackColor={{ true: '#16a34a' }} />
                </View>
              </View>
            )}

            {!therapy && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Preferred Hospital</Text>
                <TextInput
                  style={s.input}
                  value={emergency.preferredHospital}
                  onChangeText={v => setEmergency(e => ({ ...e, preferredHospital: v }))}
                  placeholder="e.g., St. Mary's General Hospital, Chicago, IL"
                  placeholderTextColor={C.textLight}
                />
              </View>
            )}

{!therapy && (
            <TouchableOpacity style={[s.btn, savingEmergency && { opacity: 0.65 }]} onPress={saveEmergency} disabled={savingEmergency}>
              {savingEmergency ? <ActivityIndicator color="#fff" size="small" /> : <><Ionicons name="checkmark-circle-outline" size={18} color="#fff" /><Text style={s.btnText}>Save Emergency Info</Text></>}
            </TouchableOpacity>
            )}

            <TouchableOpacity style={s.rowLink} onPress={() => navigation.getParent()?.navigate('EmergencyContact')}>
              <View style={[s.rowIcon, { backgroundColor: '#fff7ed' }]}><Ionicons name="call-outline" size={18} color="#ea580c" /></View>
              <Text style={s.rowLinkText}>Manage Emergency Contacts</Text>
              <Ionicons name="chevron-forward" size={16} color="#94a3b8" style={{ marginLeft: 'auto' }} />
            </TouchableOpacity>
          </>
        )}

        {/* ═══ BILLING & INSURANCE TAB ═══ */}
        {activeTab === 'billing' && (
          <>
            {!therapy && (
              <View style={s.card}>
                <Text style={s.cardTitle}>Insurance</Text>
                {insuranceInfo ? (
                  <View style={s.infoBlock}>
                    <Text style={s.infoRow}><Text style={s.infoKey}>Provider: </Text>{insuranceInfo.provider || '—'}</Text>
                    <Text style={s.infoRow}><Text style={s.infoKey}>Plan: </Text>{insuranceInfo.planType || '—'}</Text>
                    <Text style={s.infoRow}><Text style={s.infoKey}>Policy #: </Text>{insuranceInfo.policyNumber || '—'}</Text>
                    <Text style={s.infoRow}><Text style={s.infoKey}>Member ID: </Text>{insuranceInfo.memberId || '—'}</Text>
                    <Text style={s.infoRow}><Text style={s.infoKey}>Expires: </Text>{insuranceInfo.expiryDate || '—'}</Text>
                  </View>
                ) : (
                  <Text style={s.cardDesc}>No insurance on file yet.</Text>
                )}
                <TouchableOpacity style={[s.outlineBtn, { marginTop: 10 }]} onPress={() => navigation.getParent()?.navigate('InsuranceDetails')}>
                  <Ionicons name="shield-checkmark-outline" size={16} color={C.primary} />
                  <Text style={s.outlineBtnText}>{insuranceInfo ? 'Update Insurance' : 'Add Insurance'}</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={s.card}>
              <Text style={s.cardTitle}>Billing History</Text>
              {billingHistory.length === 0 ? (
                <Text style={s.cardDesc}>{variant === 'therapy' ? 'Your session payments and receipts are in Billing below.' : 'No billing records yet.'}</Text>
              ) : (
                billingHistory.slice(-10).reverse().map((b, i) => (
                  <View key={i} style={s.billingRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.billingDesc}>{b.description || 'Consultation'}</Text>
                      <Text style={s.billingDate}>{b.date || '—'}</Text>
                    </View>
                    <Text style={[s.billingAmount, { color: b.status === 'paid' ? '#16a34a' : '#dc2626' }]}>
                      {b.status === 'paid' ? '✓ ' : ''}${b.amount || 0}
                    </Text>
                  </View>
                ))
              )}
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Payment Preferences</Text>
              <TouchableOpacity style={s.rowLink} onPress={() => navigation.navigate(V.billingScreen)}>
                <View style={[s.rowIcon, { backgroundColor: C.primaryLight }]}><Ionicons name="card-outline" size={18} color="#2563eb" /></View>
                <Text style={s.rowLinkText}>Manage Billing & Payments</Text>
                <Ionicons name="chevron-forward" size={16} color="#94a3b8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* ═══ LEGAL & COMPLIANCE TAB ═══ */}
        {/* Read-only record of what was agreed, grouped by where (consent ledger).
            The checkboxes here showed defaults and could be unticked. */}
        {activeTab === 'legal' && <ConsentHistory />}

        {/* ═══ SELF-DISCHARGE TAB ═══ */}
        {activeTab === 'discharge' && (
          <>
            {alreadyDischarged ? (
              <View style={s.dischargedBanner}>
                <Ionicons name="checkmark-circle" size={36} color="#dc2626" />
                <Text style={s.dischargedTitle}>Discharge Request Submitted</Text>
                <Text style={s.dischargedDesc}>Your self-discharge request has been submitted and your doctor has been notified. You may still use the app to view your records.</Text>
              </View>
            ) : (
              <>
                <View style={[s.infoBanner, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
                  <Ionicons name="warning-outline" size={18} color="#dc2626" />
                  <Text style={[s.infoBannerText, { color: '#991b1b' }]}>Requesting self-discharge will notify your doctor and update your status. You can continue using NessaHub after submitting.</Text>
                </View>

                <View style={s.card}>
                  <Text style={s.cardTitle}>Self-Discharge Request</Text>
                  <Text style={s.cardDesc}>If you are unhappy with the service you are receiving, please fill out this form. Your doctor will be notified with full context.</Text>

                  <View style={s.fieldGroup}>
                    <Text style={s.label}>Reason for Leaving *</Text>
                    <TextInput
                      style={[s.input, { minHeight: 90, textAlignVertical: 'top' }]}
                      value={dischargeForm.reason}
                      onChangeText={v => setDischargeForm(f => ({ ...f, reason: v }))}
                      placeholder="Please describe why you wish to leave. This helps us improve our service."
                      placeholderTextColor={C.textLight}
                      multiline
                    />
                  </View>

                  <View style={s.fieldGroup}>
                    <Text style={s.label}>Additional Message to Your Doctor (optional)</Text>
                    <TextInput
                      style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]}
                      value={dischargeForm.message}
                      onChangeText={v => setDischargeForm(f => ({ ...f, message: v }))}
                      placeholder="Any additional information you'd like your doctor to know…"
                      placeholderTextColor={C.textLight}
                      multiline
                    />
                  </View>

                  <TouchableOpacity style={s.confirmRow} onPress={() => setDischargeForm(f => ({ ...f, confirmed: !f.confirmed }))}>
                    <View style={[s.checkbox, dischargeForm.confirmed && s.checkboxDanger]}>
                      {dischargeForm.confirmed && <Ionicons name="checkmark" size={14} color="#fff" />}
                    </View>
                    <Text style={s.consentLabel}>I understand that submitting this request will notify my doctor and update my patient status to "self-discharged".</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[s.dischargeSubmitBtn, (submittingDischarge || !dischargeForm.confirmed || !dischargeForm.reason.trim()) && { opacity: 0.5 }]}
                  onPress={submitDischarge}
                  disabled={submittingDischarge || !dischargeForm.confirmed || !dischargeForm.reason.trim()}
                >
                  {submittingDischarge ? <ActivityIndicator color="#fff" size="small" /> : <><Ionicons name="exit-outline" size={18} color="#fff" /><Text style={s.btnText}>Submit Discharge Request</Text></>}
                </TouchableOpacity>
              </>
            )}
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Change Password Modal */}
      <Modal visible={showPwdModal} transparent animationType="slide" onRequestClose={() => setShowPwdModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
              <Text style={s.modalTitle}>Change Password</Text>
              <TouchableOpacity onPress={() => { setShowPwdModal(false); setPwdForm({ current: '', next: '', confirm: '' }); }} style={{ marginLeft: 'auto' }}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>
            {[{ key: 'current', label: 'Current Password' }, { key: 'next', label: 'New Password' }, { key: 'confirm', label: 'Confirm New Password' }].map(f => (
              <View key={f.key} style={{ marginBottom: 12 }}>
                <Text style={s.label}>{f.label}</Text>
                <TextInput style={s.input} value={pwdForm[f.key]} onChangeText={v => setPwdForm(p => ({ ...p, [f.key]: v }))} secureTextEntry placeholderTextColor={C.textLight} placeholder="••••••••" />
              </View>
            ))}
            <TouchableOpacity style={[s.btn, changingPwd && { opacity: 0.65 }]} onPress={handleChangePassword} disabled={changingPwd}>
              {changingPwd ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.btnText}>Update Password</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Account Modal */}
      <Modal visible={showDeleteModal} transparent animationType="slide" onRequestClose={() => setShowDeleteModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Ionicons name="warning" size={22} color="#dc2626" />
              <Text style={[s.modalTitle, { color: '#dc2626', marginLeft: 8 }]}>Delete Account</Text>
              <TouchableOpacity onPress={() => setShowDeleteModal(false)} style={{ marginLeft: 'auto' }}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={[s.cardDesc, { marginBottom: 16 }]}>Your account is closed straight away and you are signed out everywhere. Health records must be kept for the period the law requires (currently 7 years); after that they are permanently deleted. This cannot be undone. Type <Text style={{ fontWeight: '700', color: '#dc2626' }}>DELETE</Text> and enter your password to confirm.</Text>
            <View style={{ marginBottom: 12 }}>
              <Text style={s.label}>Type DELETE</Text>
              <TextInput style={s.input} value={deleteConfirm} onChangeText={setDeleteConfirm} placeholder="DELETE" placeholderTextColor={C.textLight} autoCapitalize="characters" />
            </View>
            <View style={{ marginBottom: 16 }}>
              <Text style={s.label}>Your Password</Text>
              <TextInput style={s.input} value={deletePwd} onChangeText={setDeletePwd} secureTextEntry placeholder="Your current password" placeholderTextColor={C.textLight} />
            </View>
            <TouchableOpacity style={[s.dischargeSubmitBtn, deleting && { opacity: 0.65 }]} onPress={handleDeleteAccount} disabled={deleting}>
              {deleting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.btnText}>Permanently Delete My Account</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** Styles for a palette: medical blue, or green for therapy clients. */
const makeStyles = (MedicalColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: MedicalColors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { flex: 1, padding: 16 },

  // Tab bar
  tabBar: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', maxHeight: 52 },
  tabBarContent: { paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f8fafc' },
  tabActive: { backgroundColor: MedicalColors.primaryLight, borderColor: MedicalColors.primary },
  tabActiveDanger: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  tabText: { fontSize: 12, fontWeight: '600', color: '#94a3b8' },
  tabTextActive: { color: MedicalColors.primary },
  tabTextDanger: { color: '#dc2626' },

  // Profile header
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: MedicalColors.border },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: MedicalColors.primary, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 24, fontWeight: '800', color: '#fff' },
  avatarAction: { marginTop: 6, fontSize: 13, fontWeight: '700', color: MedicalColors.primary },
  profileName: { fontSize: 16, fontWeight: '700', color: MedicalColors.text },
  profileEmail: { fontSize: 12, color: MedicalColors.textSecondary, marginTop: 2 },

  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: MedicalColors.border },
  cardTitle: { fontSize: 14, fontWeight: '700', color: MedicalColors.text, marginBottom: 10 },
  cardDesc: { fontSize: 12, color: MedicalColors.textSecondary, lineHeight: 18, marginBottom: 4 },

  fieldGroup: { marginBottom: 12 },
  label: { fontSize: 11, fontWeight: '700', color: MedicalColors.textSecondary, marginBottom: 5, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderWidth: 1.5, borderColor: MedicalColors.border, borderRadius: 10, padding: 12, fontSize: 14, color: MedicalColors.text, backgroundColor: '#fafafa' },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14, marginTop: 4 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, borderColor: MedicalColors.border, backgroundColor: '#fff' },
  chipSelected: { borderColor: MedicalColors.primary, backgroundColor: MedicalColors.primaryLight },
  chipText: { fontSize: 13, fontWeight: '600', color: MedicalColors.textSecondary },
  chipTextSelected: { color: MedicalColors.primary },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: MedicalColors.primary, borderRadius: 12, paddingVertical: 14, marginBottom: 12 },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderColor: MedicalColors.primary, borderRadius: 12, paddingVertical: 11 },
  outlineBtnText: { color: MedicalColors.primary, fontSize: 14, fontWeight: '600' },
  dischargeSubmitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#dc2626', borderRadius: 12, paddingVertical: 14, marginBottom: 12 },

  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  toggleLabel: { fontSize: 13, fontWeight: '600', color: MedicalColors.text, marginBottom: 2 },
  toggleDesc: { fontSize: 11, color: MedicalColors.textSecondary, lineHeight: 16 },

  rowIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: MedicalColors.border },
  rowLinkText: { flex: 1, fontSize: 14, fontWeight: '600', color: MedicalColors.text },

  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderColor: '#fecaca', borderRadius: 12, paddingVertical: 14, marginBottom: 12, backgroundColor: '#fef2f2' },
  logoutText: { color: '#dc2626', fontSize: 15, fontWeight: '700' },

  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', marginBottom: 8 },
  deleteBtnText: { color: '#dc2626', fontSize: 14, fontWeight: '700' },

  infoBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#fffbeb', borderRadius: 10, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: '#fde68a' },
  infoBannerText: { flex: 1, fontSize: 12, color: '#92400e', lineHeight: 18 },

  infoBlock: { backgroundColor: '#f8fafc', borderRadius: 10, padding: 12, marginBottom: 8 },
  infoRow: { fontSize: 13, color: MedicalColors.text, marginBottom: 4 },
  infoKey: { fontWeight: '700' },

  billingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  billingDesc: { fontSize: 13, fontWeight: '600', color: MedicalColors.text },
  billingDate: { fontSize: 11, color: MedicalColors.textSecondary, marginTop: 1 },
  billingAmount: { fontSize: 15, fontWeight: '700' },

  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f8fafc' },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#cbd5e1', justifyContent: 'center', alignItems: 'center', flexShrink: 0, marginTop: 1 },
  checkboxChecked: { backgroundColor: MedicalColors.primary, borderColor: MedicalColors.primary },
  checkboxDanger: { backgroundColor: '#dc2626', borderColor: '#dc2626' },
  consentLabel: { fontSize: 13, fontWeight: '600', color: MedicalColors.text, flex: 1 },
  consentDesc: { fontSize: 11, color: MedicalColors.textSecondary, marginTop: 2, lineHeight: 16 },

  logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 6 },
  logText: { fontSize: 11, color: MedicalColors.textSecondary, flex: 1 },

  confirmRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, backgroundColor: '#fef2f2', borderRadius: 10, marginTop: 10 },

  dischargedBanner: { alignItems: 'center', padding: 40, gap: 12 },
  dischargedTitle: { fontSize: 18, fontWeight: '800', color: '#dc2626', textAlign: 'center' },
  dischargedDesc: { fontSize: 13, color: MedicalColors.textSecondary, textAlign: 'center', lineHeight: 20 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 16 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: MedicalColors.text },
});
