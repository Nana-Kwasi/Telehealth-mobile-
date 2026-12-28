import React, { useState, useEffect } from 'react';
import {
  Image,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Modal,
  DeviceEventEmitter,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NessaHubHeartLogo from '../components/NessaHubHeartLogo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signInWithEmailOrUsername, completeTwoFactorSignIn, signInWithRefreshToken } from '../services/authService';
import { activeService } from '../utils/careServices';
import { api } from '../services/apiClient';
import { fetchClientData } from '../services/clientDataService';
import { Colors } from '../constants/colors';
import { logAction, A } from '../utils/auditLogger';
import { PRIVACY_STORAGE_KEY, syncPrivacyConsentToUser } from '../services/privacyConsentService';
import { resetToHomeCarePatientDashboard } from '../utils/homeCareNavigation';
import { applyCoupleLandingIfNeeded } from '../services/coupleTherapyService';
import { COUPLE_STORAGE_KEYS } from '../constants/coupleTherapyConfig';
import {
  biometricCapability,
  isBiometricLoginEnabled,
  unlockRefreshToken,
  disableBiometricLogin,
  enableBiometricLogin,
} from '../services/biometricAuth';

const friendlyAuthError = (err) => {
  const msg = err?.message || err?.error || 'Unable to sign in right now.';
  if (msg.includes('Session expired')) return 'Your session expired. Please sign in again.';
  if (msg.includes('verification') || msg.includes('code')) return msg;
  if (msg.includes('invalid') || msg.includes('incorrect') || msg.includes('credential')) {
    return 'That email and password do not match. Please try again.';
  }
  return msg;
};

const SMOKE = '#f5f5f5';
const SMOKE_CLEAR = 'rgba(245,245,245,0)';
const GREEN = '#2f7d43';
const GREEN_DARK = '#1d4a2c';

const LoginScreen = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // The doctor is partly off the right side and carries on behind the glass
  // card, so the frosting has something to show.
  const doctorWidth = Math.min(width * 0.63, 340);
  const doctorHeight = doctorWidth * (1060 / 1077);
  const heroHeight = insets.top + Math.max(doctorHeight + 14, 254);
  const [showPassword, setShowPassword] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [challengeEmail, setChallengeEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);
  // "Face ID" / "Fingerprint" / "Biometrics" — whatever this device actually has.
  const [biometricLabel, setBiometricLabel] = useState('Biometrics');

  // Forgot password modal state
  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    const prime = async () => {
      if (!route.params?.coupleResume) return;
      const { coupleId, partnerRole } = route.params;
      const pairs = [];
      if (coupleId) pairs.push([COUPLE_STORAGE_KEYS.coupleId, coupleId]);
      if (partnerRole) pairs.push([COUPLE_STORAGE_KEYS.partnerRole, partnerRole]);
      if (pairs.length) await AsyncStorage.multiSet(pairs);
    };
    prime();
  }, [route.params?.coupleResume, route.params?.coupleId, route.params?.partnerRole]);

  useEffect(() => {
    const probeBiometric = async () => {
      try {
        // Capability is measured FIRST and unconditionally. It used to be
        // checked only when enrolment was already on, so the screen could
        // never say "this device supports Face ID" to someone who had not
        // turned it on yet — and there was no way to discover the feature
        // from here at all.
        const capability = await biometricCapability();
        setBiometricReady(Boolean(capability.available));
        setBiometricLabel(capability.label || 'Biometrics');

        const enabled = await isBiometricLoginEnabled();
        setBiometricEnabled(enabled);

        // Only auto-prompt when there is actually a saved session to unlock.
        if (enabled && capability.available) {
          await attemptBiometricLogin(true);
        }
      } catch {
        setBiometricEnabled(false);
        setBiometricReady(false);
      }
    };
    probeBiometric();
  }, []);

  const attemptBiometricLogin = async (enabledOverride = biometricEnabled) => {
    if (!enabledOverride) return;
    setError('');

    try {
      const capability = await biometricCapability();
      if (!capability.available) {
        await disableBiometricLogin();
        setBiometricEnabled(false);
        setBiometricReady(false);
        setError('Biometric sign-in is not available on this device. Please log in with your password to re-enable it.');
        return;
      }

      setLoading(true);
      const refreshToken = await unlockRefreshToken('Use Face ID or fingerprint to sign in');
      if (!refreshToken) {
        setLoading(false);
        return;
      }

      const result = await signInWithRefreshToken(refreshToken);
      await completeSignIn(result.role, result.profile, result.refreshToken);
    } catch (err) {
      const msg = String(err?.message || '');
      // Maintenance refuses the session without spending the saved sign-in, so
      // Face ID must stay set up for when the platform is back.
      if (!err?.maintenance && (msg.includes('reuse detected') || msg.includes('revoked') || msg.includes('expired'))) {
        await disableBiometricLogin();
        setBiometricEnabled(false);
        setBiometricReady(false);
        setError('Your saved biometric sign-in expired. Please log in with your password to set it up again.');
      } else {
        setError(friendlyAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    if (!biometricEnabled) {
      setError(`Sign in with your password once, then turn on ${biometricLabel} when asked.`);
      return;
    }
    await attemptBiometricLogin(true);
  };

  const handleLogin = async () => {
    setError('');

    if (!identifier || !password) {
      setError('Both fields are required!');
      return;
    }

    try {
      setLoading(true);
      const result = await signInWithEmailOrUsername(identifier, password);

      if (result.twoFactorRequired) {
        setChallengeId(result.challengeId);
        setChallengeEmail(result.email || identifier);
        setVerificationCode('');
        setLoading(false);
        return;
      }

      await completeSignIn(result.role, result.profile, result.refreshToken);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTwoFactor = async () => {
    if (!challengeId) {
      setError('The verification code is missing. Please sign in again.');
      return;
    }

    if (!verificationCode.trim()) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    try {
      setLoading(true);
      const result = await completeTwoFactorSignIn(challengeId, verificationCode);
      await completeSignIn(result.role, result.profile, result.refreshToken);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Everything after a real token exists. Shared by the password, 2FA and
   * biometric paths so all three land in the same state — routing, stored
   * profile and privacy sync included.
   */
  /**
   * Offer biometric enrolment straight after a password sign-in.
   *
   * Asked here because this is the only moment we hold a fresh refresh token
   * AND have the user's attention. Burying it in Settings meant most people
   * never found it, and the login screen had nothing to show them.
   *
   * Declining is remembered for the session only — it is a prompt, not a
   * commitment, and Settings still has the switch.
   */
  const offerBiometricEnrolment = async (refreshToken, email) => {
    if (!refreshToken) return;
    try {
      if (await isBiometricLoginEnabled()) return;
      const capability = await biometricCapability();
      if (!capability.available) return;

      await new Promise((resolve) => {
        Alert.alert(
          `Use ${capability.label} next time?`,
          `Sign in with ${capability.label} instead of typing your password. `
          + 'Your password is never stored on this device.',
          [
            { text: 'Not now', style: 'cancel', onPress: resolve },
            {
              text: `Use ${capability.label}`,
              onPress: async () => {
                await enableBiometricLogin(refreshToken, email);
                resolve();
              },
            },
          ],
          { cancelable: false },
        );
      });
    } catch {
      // Enrolment is a convenience; never block a completed sign-in on it.
    }
  };

  const completeSignIn = async (role, profile, refreshToken) => {
    // Ask before routing away — once the navigator replaces this screen the
    // moment is gone.
    await offerBiometricEnrolment(refreshToken, profile?.email || identifier);
    try {
      const allowedRoles = [
        'client', 'patient', 'therapist', 'admin', 'doctor',
        'pharmacy', 'branch_user', 'lab', 'lab_branch', 'scan', 'scan_branch', 'homecare_nurse',
      ];
      if (role === 'insurer' || role === 'facility') {
        // Insurer staff and facilities (clinic, hospital, dental, optical, physio) work on the web dashboard.
        setError(role === 'insurer'
          ? 'Insurer accounts use the NessaHub web dashboard. Please sign in at nessahub.com on a computer.'
          : 'Facility accounts use the NessaHub web dashboard. Please sign in at nessahub.com on a computer.');
        return;
      }
      if (!allowedRoles.includes(role)) {
        setError('Unable to determine your account type. Please contact support.');
        return;
      }
      logAction(A.LOGIN_SUCCESS, { role, identifier }, role);

      const privacyAccepted = await AsyncStorage.getItem(PRIVACY_STORAGE_KEY);
      if (privacyAccepted === 'true') {
        syncPrivacyConsentToUser({
          userId: profile?.id,
          role,
          profileId: profile?.id,
        }).catch(() => {});
      }

      await AsyncStorage.setItem('userRole', role);
      await AsyncStorage.setItem('userName', profile?.name || profile?.displayName || identifier);
      await AsyncStorage.setItem('userId', profile?.id || '');
      await AsyncStorage.setItem('userProfile', JSON.stringify(profile));
      await AsyncStorage.setItem('isAuthenticated', 'true');

      // AppNavigator resolves `profile` once, in its start-up session check — which
      // runs before this login, so its state is still null. Dashboards that take
      // `profile` as a prop (pharmacy/branch/lab/scan) would render with null and
      // load nothing. Tell the navigator to re-read the profile we just stored.
      DeviceEventEmitter.emit('refreshProfile');

      // Therapists and admins go to therapist dashboard
      if (role === 'therapist' || role === 'admin') {
        await AsyncStorage.setItem('userIntent', 'therapist');
        navigation.replace('TherapistMain');
        return;
      }

      // Doctors go to the dedicated Doctor Portal
      if (role === 'doctor') {
        await AsyncStorage.setItem('userIntent', 'doctor');
        navigation.replace('DoctorMain');
        return;
      }

      if (role === 'pharmacy') {
        await AsyncStorage.setItem('userIntent', 'pharmacy');
        navigation.replace('PharmacyMain');
        return;
      }
      if (role === 'branch_user') {
        await AsyncStorage.setItem('userIntent', 'branch');
        navigation.replace('BranchMain');
        return;
      }
      if (role === 'lab') {
        await AsyncStorage.setItem('userIntent', 'lab');
        navigation.replace('LabMain');
        return;
      }
      if (role === 'lab_branch') {
        await AsyncStorage.setItem('userIntent', 'lab_branch');
        navigation.replace('LabBranchMain');
        return;
      }
      if (role === 'scan') {
        await AsyncStorage.setItem('userIntent', 'scan');
        navigation.replace('ScanMain');
        return;
      }
      if (role === 'scan_branch') {
        await AsyncStorage.setItem('userIntent', 'scan_branch');
        navigation.replace('ScanBranchMain');
        return;
      }
      if (role === 'homecare_nurse') {
        await AsyncStorage.setItem('userIntent', 'homecare_nurse');
        navigation.replace('HomeCareNurseMain');
        return;
      }

      // Medical care and therapy share one account: open the service this person
      // last used (see utils/careServices). Medical goes straight to its
      // dashboard, skipping the therapy client-data fetch below.
      const service = await activeService(profile, role);
      if (service === 'medical') {
        await AsyncStorage.setItem('userIntent', 'medical');
        if (profile?.id) await AsyncStorage.setItem('th.clientId', profile.id);
        navigation.replace('MedicalMain');
        return;
      }
      if ((await AsyncStorage.getItem('userIntent')) !== 'homecare') {
        await AsyncStorage.setItem('userIntent', 'therapy');
      }

      if (profile?.clientId) {
        await AsyncStorage.setItem('th.clientId', profile.clientId);
      } else if (profile?.id) {
        await AsyncStorage.setItem('th.clientId', profile.id);
      }

      let clientData = null;
      try {
        clientData = await fetchClientData();
        console.log('Client data fetched on login:', clientData);
      } catch (error) {
        console.error('Error fetching client data on login:', error);
      }

      if (role === 'client') {
        const coupleProfile = {
          ...profile,
          ...(clientData || {}),
          coupleId: profile?.coupleId || clientData?.coupleId,
          therapyType: profile?.therapyType || clientData?.therapyType,
          couplePartnerRole: profile?.couplePartnerRole || clientData?.couplePartnerRole,
          coupleIntakeComplete: profile?.coupleIntakeComplete ?? clientData?.coupleIntakeComplete,
        };
        const coupleHandled = await applyCoupleLandingIfNeeded(navigation, coupleProfile);
        if (coupleHandled) return;
      }

      if (profile?.userIntent === 'homecare') {
        resetToHomeCarePatientDashboard(navigation);
      } else {
        navigation.replace('Main');
      }
    } catch (e) {
      logAction(A.LOGIN_FAILED, { error: e.message, identifier });
      setError(e.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const openForgotPassword = () => {
    // Pre-fill with email if identifier looks like an email
    const looksLikeEmail = identifier.includes('@');
    setResetEmail(looksLikeEmail ? identifier : '');
    setResetSent(false);
    setShowForgot(true);
  };

  const handleSendReset = async () => {
    if (!resetEmail.trim()) {
      Alert.alert('Email required', 'Please enter your email address.');
      return;
    }
    setResetSending(true);
    try {
      await api('/api/v1/auth/password-reset', { method: 'POST', authenticated: false, body: { email: resetEmail.trim() } });
      setResetSent(true);
    } catch (err) {
      const msg = err?.message || 'Failed to send reset email. Please try again.';
      Alert.alert('Error', msg);
    } finally {
      setResetSending(false);
    }
  };

  return (
    // The clinic photo and the doctor fill only the top; it fades into smoke
    // white behind the card.
    <View style={styles.bg}>
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}
      >
        <View style={[styles.heroArt, { height: heroHeight + 360 }]} pointerEvents="none">
          <Image
            source={require('../../assets/login-hero-bg.jpg')}
            style={styles.heroImage}
            resizeMode="cover"
            accessible={false}
          />
          <Image
            source={require('../../assets/login-doctor.png')}
            style={{
              position: 'absolute',
              top: heroHeight - doctorHeight,
              right: -doctorWidth * 0.11,
              width: doctorWidth,
              height: doctorWidth * (1461 / 1077),
            }}
            accessible={false}
          />
          <LinearGradient colors={[SMOKE_CLEAR, SMOKE]} style={styles.heroFade} />
        </View>

        <View style={{ height: heroHeight, paddingTop: insets.top + 4 }}>
          {navigation.canGoBack() ? (
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="chevron-back" size={22} color={GREEN_DARK} />
            </TouchableOpacity>
          ) : <View style={styles.backSpace} />}
          <NessaHubHeartLogo width={Math.min(width * 0.52, 260)} />
          <Text style={styles.title} maxFontSizeMultiplier={1.15}>Welcome Back!</Text>
          <Text style={styles.subtitle} maxFontSizeMultiplier={1.15}>
            Sign in to access your{'\n'}health services <Ionicons name="heart-outline" size={17} color="#3f9a55" />
          </Text>
        </View>

        <View style={styles.formContainer}>
          <View style={styles.glass} pointerEvents="none">
            <BlurView
              intensity={38}
              tint="light"
              experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255,255,255,0.30)', 'rgba(245,245,245,0.50)', 'rgba(214,240,222,0.55)', 'rgba(245,245,245,0.62)']}
              locations={[0, 0.4, 0.72, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
          {error ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {challengeId ? (
            <>
              <View style={styles.inputContainer}>
                <Text style={[styles.label, { marginBottom: 8 }]}>Verification code</Text>
                <Text style={styles.challengeText}>
                  A 6-digit code was sent to {challengeEmail || 'you'}.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your code"
                  placeholderTextColor={Colors.textLight}
                  value={verificationCode}
                  onChangeText={setVerificationCode}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>

              <TouchableOpacity
                style={[styles.loginButton, loading && styles.loginButtonDisabled]}
                onPress={handleVerifyTwoFactor}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.surface} />
                ) : (
                  <Text style={styles.loginButtonText}>Verify Code</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => {
                  setChallengeId('');
                  setVerificationCode('');
                  setError('');
                }}
              >
                <Text style={styles.secondaryButtonText}>Use a different sign-in method</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.inputContainer}>
                <View style={styles.labelRow}>
                  <View style={styles.iconCircle}><Ionicons name="mail" size={17} color={GREEN} /></View>
                  <Text style={styles.label}>Email or Username</Text>
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your email or username"
                  placeholderTextColor="#5b6470"
                  accessibilityLabel="Email or Username"
                  value={identifier}
                  onChangeText={setIdentifier}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="username"
                  textContentType="username"
                />
              </View>

              <View style={styles.inputContainer}>
                <View style={styles.labelRow}>
                  <View style={styles.iconCircle}><Ionicons name="lock-closed" size={17} color={GREEN} /></View>
                  <Text style={styles.label}>Password</Text>
                  <TouchableOpacity onPress={openForgotPassword} style={styles.forgotButton} accessibilityRole="button">
                    <Text style={styles.forgotLink}>Forgot Password?</Text>
                  </TouchableOpacity>
                </View>
                <View>
                  <TextInput
                    style={[styles.input, styles.passwordInput]}
                    placeholder="Enter your password"
                    placeholderTextColor="#5b6470"
                    accessibilityLabel="Password"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="go"
                    onSubmitEditing={handleLogin}
                  />
                  <TouchableOpacity
                    style={styles.eyeButton}
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons name={showPassword ? 'eye-outline' : 'eye-off-outline'} size={22} color="#6b7480" />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.signInShadow, loading && styles.loginButtonDisabled]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Sign In"
              >
                <LinearGradient
                  colors={['rgba(56,150,82,0.86)', 'rgba(33,108,58,0.92)', 'rgba(56,150,82,0.80)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.signInButton}
                >
                  <LinearGradient
                    colors={['rgba(255,255,255,0.38)', 'rgba(255,255,255,0.04)']}
                    style={styles.gloss}
                    pointerEvents="none"
                  />
                  {loading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <>
                      <Text style={styles.signInText}>Sign In</Text>
                      <View style={styles.signInArrow}>
                        <Ionicons name="arrow-forward" size={17} color="#ffffff" />
                      </View>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              {biometricReady ? (
                <>
                  <View style={styles.orRow}>
                    <View style={styles.orLine} />
                    <Text style={styles.orText}>OR</Text>
                    <View style={styles.orLine} />
                  </View>
                  <TouchableOpacity
                    style={styles.biometricButton}
                    onPress={handleBiometricLogin}
                    disabled={loading}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name={biometricLabel === 'Face ID' ? 'scan-outline' : 'finger-print-outline'}
                      size={22}
                      color={GREEN}
                    />
                    <Text style={styles.biometricButtonText}>Sign in with {biometricLabel}</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <View style={styles.secureRow}>
                <Ionicons name="shield-checkmark" size={18} color={GREEN} />
                <Text style={styles.secureText}>Your data is secure with NessaHub</Text>
              </View>
            </>
          )}
        </View>
      </ScrollView>

      <Modal visible={showForgot} transparent animationType="fade" onRequestClose={() => setShowForgot(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            {resetSent ? (
              <>
                <View style={styles.successIcon}>
                  <Text style={{ fontSize: 32 }}>✅</Text>
                </View>
                <Text style={styles.modalTitle}>Email Sent!</Text>
                <Text style={styles.modalSubtitle}>
                  A password reset link has been sent to{'\n'}
                  <Text style={{ fontWeight: '700', color: Colors.primary }}>{resetEmail}</Text>.
                  {'\n\n'}Check your inbox (and spam folder) and follow the link to reset your password.
                </Text>
                <TouchableOpacity style={styles.resetBtn} onPress={() => setShowForgot(false)}>
                  <Text style={styles.resetBtnText}>Back to Login</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>Reset Password</Text>
                <Text style={styles.modalSubtitle}>
                  Enter your account email address. We'll send you a link to reset your password.
                </Text>
                <Text style={styles.inputLabel}>Email Address</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="your@email.com"
                  placeholderTextColor={Colors.textLight}
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={[styles.resetBtn, resetSending && { opacity: 0.6 }]}
                  onPress={handleSendReset}
                  disabled={resetSending}
                >
                  {resetSending ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.resetBtnText}>Send Reset Email</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowForgot(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: SMOKE },
  container: { flex: 1 },
  heroArt: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  heroImage: { width: '100%', height: '100%' },
  heroFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 300 },
  backButton: {
    width: 34,
    height: 34,
    marginLeft: 16,
    marginBottom: 8,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  backSpace: { height: 26 },
  title: {
    marginTop: 20,
    marginLeft: 20,
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: GREEN_DARK,
  },
  subtitle: {
    marginTop: 4,
    marginLeft: 20,
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '500',
    color: '#36454f',
  },
  formContainer: {
    marginHorizontal: 12,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 20,
    boxShadow: '0px 10px 28px rgba(23,64,42,0.16)',
  },
  // The frosted pane behind the form: blur, a light tint and a bright edge.
  glass: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.95)',
  },
  errorContainer: {
    backgroundColor: '#ffebee',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  errorText: {
    color: Colors.error,
    fontSize: 14,
    textAlign: 'center',
  },
  inputContainer: { marginBottom: 18 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#d8efdd',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  label: { fontSize: 15, fontWeight: '700', color: GREEN_DARK },
  forgotButton: { marginLeft: 'auto', paddingVertical: 6 },
  forgotLink: { fontSize: 14, color: GREEN, fontWeight: '700' },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.95)',
    borderRadius: 26,
    paddingHorizontal: 18,
    paddingVertical: 14,
    fontSize: 16,
    color: '#1f2937',
    backgroundColor: 'rgba(255,255,255,0.42)',
    boxShadow: 'inset 0px 1px 3px rgba(23,64,42,0.12), 0px 1px 2px rgba(23,64,42,0.10)',
  },
  passwordInput: { paddingRight: 54 },
  eyeButton: {
    position: 'absolute',
    right: 4,
    top: 0,
    bottom: 0,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInShadow: {
    marginTop: 6,
    borderRadius: 28,
    boxShadow: '0px 6px 16px rgba(23,64,42,0.24)',
  },
  signInButton: {
    minHeight: 56,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Light catching the top half of the glass button.
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '46%' },
  signInText: { color: '#ffffff', fontSize: 19, fontWeight: '700' },
  signInArrow: {
    position: 'absolute',
    right: 18,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 14 },
  orLine: { flex: 1, height: 1, backgroundColor: '#c3cdc6' },
  orText: { fontSize: 13, fontWeight: '700', color: '#36454f' },
  secureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 },
  secureText: { fontSize: 13, fontWeight: '600', color: GREEN },
  loginButton: {
    backgroundColor: 'rgba(38,116,63,0.88)',
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    padding: 16,
    alignItems: 'center',
    marginTop: 10,
    boxShadow: '0px 6px 16px rgba(23,64,42,0.24)',
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  loginButtonText: {
    color: Colors.surface,
    fontSize: 16,
    fontWeight: '600',
  },
  // ── Biometric sign-in ──
  biometricButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: 'rgba(47,125,67,0.75)',
    backgroundColor: 'rgba(255,255,255,0.38)',
    boxShadow: 'inset 0px 0px 0px 1.5px rgba(255,255,255,0.8), 0px 3px 10px rgba(23,64,42,0.10)',
  },
  biometricButtonText: { fontSize: 16, fontWeight: '700', color: GREEN },

  secondaryButton: {
    marginTop: 12,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: 'rgba(47,125,67,0.75)',
    padding: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.38)',
  },
  secondaryButtonText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  challengeText: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginBottom: 12,
    lineHeight: 20,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 28,
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 12,
  },
  successIcon: {
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 10,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  inputLabel: {
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  modalInput: {
    width: '100%',
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: '#0f172a',
    backgroundColor: '#f8fafc',
    marginBottom: 16,
  },
  resetBtn: {
    width: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 12,
    padding: 15,
    alignItems: 'center',
    marginBottom: 10,
  },
  resetBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  cancelBtn: {
    width: '100%',
    padding: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#64748b',
    fontSize: 14,
    fontWeight: '500',
  },
});

export default LoginScreen;
