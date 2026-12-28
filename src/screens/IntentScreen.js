import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ImageBackground,
  StatusBar,
  ScrollView,
  Linking,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../constants/colors';
import TherapyTypeModal from '../components/TherapyTypeModal';
import { clearFlow, updateFlow } from '../services/medpsychFlow';
import { PROVIDER_PORTAL_LINKS } from '../constants/providerPortal';

const INTENT_OPTIONS = [
  {
    key: 'therapy',
    title: 'Psychiatry',
    sub: 'Mental health',
    icon: 'brain',
    color: '#6ee7b7',
    styleKey: 'pillTherapy',
  },
  {
    key: 'medical',
    title: 'Doctor',
    sub: 'Medical care',
    icon: 'stethoscope',
    color: '#93c5fd',
    styleKey: 'pillMedical',
  },
  // Home Care is parked, not removed — the module, its navigator and its
  // screens are untouched, so restoring this entry brings it straight back.
  // {
  //   key: 'homecare',
  //   title: 'Home-Care',
  //   sub: 'At-home support',
  //   emoji: '🏠',
  //   styleKey: 'pillHomeCare',
  // },
  {
    key: 'medpsych',
    title: 'Psychology & Counseling',
    sub: 'Talking therapy',
    icon: 'head-heart-outline',
    color: '#fcd34d',
    styleKey: 'pillCounsel',
  },
  {
    // For someone ALREADY under care elsewhere who wants an independent view on
    // one decision. Separate from the line above because the intake differs —
    // a short case questionnaire rather than the full programme one — and so
    // does the dashboard they land on.
    key: 'second_opinion',
    title: 'Second Opinion',
    sub: 'Review my current care',
    icon: 'file-search-outline',
    color: '#5eead4',
    styleKey: 'pillSecond',
  },
];

/** Forget any earlier, unfinished sign-up and record which service this one is. */
async function startFreshFlow(serviceType, therapyType) {
  try {
    await clearFlow();
    await updateFlow({ serviceType, ...(therapyType ? { therapyType } : {}) });
  } catch (_) { /* the sign-up screen still sets it on continue */ }
}

const IntentScreen = ({ navigation }) => {
  // White clock and battery only here; this screen stays mounted under the others.
  const focused = useIsFocused();
  // Psychology & Counseling asks WHICH kind of therapy before the sign-up
  // form, then hands off to the flow that already handles it.
  const [showTypeModal, setShowTypeModal] = useState(false);

  const startCounselling = async (therapyType) => {
    setShowTypeModal(false);

    // Persist the choice the same way WelcomeScreen does, so every downstream
    // screen reads one value from one place. Clearing the stale per-flow keys
    // first matters: a half-finished teen or couple attempt leaves parent,
    // child and invite records behind, and picking a different type afterwards
    // would carry them into the new one.
    try {
      await AsyncStorage.multiRemove([
        'th.parentInfo', 'th.childInfo', 'th.parentConsent',
        'th.coupleId', 'th.couplePartnerRole', 'th.coupleInviteToken',
      ]);
      await AsyncStorage.setItem('th.onboard', JSON.stringify({
        therapyType, startedAt: new Date().toISOString(),
      }));
    } catch (_) {}

    // Teen and couples have their own established journeys — parent/guardian
    // consent, and partner invitation. They are reused as they are rather than
    // rebuilt inside this flow.
    if (therapyType === 'teen') {
      navigation.navigate('ParentGuardianInfo');
      return;
    }
    if (therapyType === 'couples') {
      navigation.navigate('CoupleInitiation');
      return;
    }

    // Individual talking therapy: questionnaire → sign up → choose a therapist,
    // the same client journey as on the web. It used to open the paid
    // psychiatrist sign-up, which shares its screens with Second Opinion.
    await startFreshFlow('medpsych', therapyType); // clears any half-finished Second Opinion sign-up
    try {
      await AsyncStorage.setItem('userIntent', 'therapy');
      await AsyncStorage.multiRemove(['th.medicalSkip', 'th.pendingBooking']);
    } catch (_) {}
    navigation.navigate('Questionnaire', { therapyType: 'individual' });
  };

  const handleSelect = async (intent) => {
    try {
      await AsyncStorage.setItem('userIntent', intent);
      // Leftovers from an earlier Doctor attempt must not steer a different sign-up.
      if (intent !== 'medical') await AsyncStorage.multiRemove(['th.medicalSkip', 'th.pendingBooking']);
    } catch (_) {}

    if (intent === 'therapy') {
      navigation.navigate('Welcome');
      return;
    }
    if (intent === 'medical') {
      navigation.navigate('MedicalIntake');
      return;
    }
    if (intent === 'homecare') {
      navigation.navigate('HomeCareFlow', { screen: 'HomeCareHome' });
      return;
    }
    if (intent === 'medpsych') {
      setShowTypeModal(true);
      return;
    }
    if (intent === 'second_opinion') {
      // Same policy gate — the consents are identical — carrying its own
      // service type so the gate knows which intake to ask for afterwards.
      await startFreshFlow('second_opinion');
      navigation.navigate('MedPsychSignUp', { service: 'second_opinion' });
    }
  };

  return (
    <ImageBackground
      source={require('../../assets/back.jpeg')}
      style={styles.bg}
      resizeMode="cover"
    >
      {focused ? <StatusBar barStyle="light-content" /> : null}
      {/* Scrolls only when the screen is too short for everything (small phones,
          large text); otherwise it lays out exactly as before. */}
      <ScrollView style={styles.overlayScroll} contentContainerStyle={styles.overlay} showsVerticalScrollIndicator={false} bounces={false}>
        <View style={styles.brand}>
          <View style={styles.logoMark}>
            <Text style={styles.logoLetter}>N</Text>
          </View>
          <Text style={styles.logoName}>NessaHub</Text>
        </View>

        <View style={styles.headline}>
          <Text style={styles.title}>Your health,{'\n'}your way.</Text>
          <Text style={styles.sub}>What do you need today?</Text>
        </View>

        <View style={styles.pillsRow}>
          {INTENT_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={[styles.pill, styles[opt.styleKey]]}
              onPress={() => handleSelect(opt.key)}
              activeOpacity={0.82}
            >
              <View style={styles.pillTop}>
                <View style={[styles.pillIcon, { backgroundColor: `${opt.color}26`, borderColor: `${opt.color}66` }]}>
                  <MaterialCommunityIcons name={opt.icon} size={22} color={opt.color} />
                </View>
                <Ionicons name="arrow-forward" size={16} color="rgba(255,255,255,0.55)" />
              </View>
              {/* Capped scaling: with large system text the titles broke
                  mid-word ("Psychiatr / y") in a too-narrow card. */}
              <Text style={styles.pillTitle} numberOfLines={2} maxFontSizeMultiplier={1.2}>{opt.title}</Text>
              <Text style={styles.pillSub} numberOfLines={2} maxFontSizeMultiplier={1.2}>{opt.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View>
          {/* Healthcare providers apply on the provider portal in the browser. */}
          <TouchableOpacity
            style={styles.providerCard}
            onPress={() => Linking.openURL(PROVIDER_PORTAL_LINKS.home).catch(() => {})}
            activeOpacity={0.85}
            accessibilityRole="link"
            accessibilityLabel="Healthcare provider? Apply to join NessaHub. Opens onboard.nessahub.com"
          >
            <MaterialCommunityIcons name="hospital-building" size={18} color="#5eead4" />
            <Text style={styles.providerText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>
              Healthcare provider? <Text style={styles.providerTextStrong}>Join NessaHub</Text>
            </Text>
            <View style={styles.providerBtn}>
              <Text style={styles.providerBtnText} maxFontSizeMultiplier={1.2}>Apply</Text>
              <Ionicons name="open-outline" size={13} color="#0b2a4a" />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.loginBtn}
            onPress={() => navigation.navigate('Login')}
            activeOpacity={0.75}
          >
            <Text style={styles.loginBtnText}>Already have an account? Sign in</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      <TherapyTypeModal
        visible={showTypeModal}
        onClose={() => setShowTypeModal(false)}
        onSelect={startCounselling}
      />

    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  overlayScroll: {
    flex: 1,
    backgroundColor: 'rgba(10,20,14,0.72)',
  },
  overlay: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 72,
    paddingBottom: 32,
    justifyContent: 'space-between',
    gap: 20,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: {
    color: 'white',
    fontWeight: '800',
    fontSize: 18,
  },
  logoName: {
    fontSize: 20,
    fontWeight: '800',
    color: 'white',
    letterSpacing: -0.3,
  },
  headline: {
    marginTop: -40,
  },
  title: {
    fontSize: 38,
    fontWeight: '800',
    color: '#ffffff',
    lineHeight: 44,
    letterSpacing: -0.8,
    marginBottom: 10,
  },
  sub: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.6)',
    fontWeight: '400',
  },
  // Two by two: four cards across left each about 80pt wide, too narrow for
  // the titles at any text size above the smallest.
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  pill: {
    width: '48.4%',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    minHeight: 124,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  pillTherapy: { backgroundColor: 'rgba(74,124,89,0.28)', borderColor: 'rgba(110,231,183,0.35)' },
  pillMedical: { backgroundColor: 'rgba(30,107,184,0.26)', borderColor: 'rgba(147,197,253,0.35)' },
  pillCounsel: { backgroundColor: 'rgba(184,134,11,0.24)', borderColor: 'rgba(252,211,77,0.35)' },
  pillHomeCare: { backgroundColor: 'rgba(180,83,9,0.22)', borderColor: 'rgba(253,186,116,0.4)' },
  pillSecond: { backgroundColor: 'rgba(13,148,136,0.24)', borderColor: 'rgba(94,234,212,0.35)' },
  pillTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  pillIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    lineHeight: 19,
    marginBottom: 3,
  },
  pillSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
    lineHeight: 16,
  },
  providerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingLeft: 14,
    paddingRight: 9,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(94,234,212,0.3)',
    backgroundColor: 'rgba(11,42,74,0.5)',
  },
  providerText: {
    flex: 1,
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.75)',
  },
  providerTextStrong: {
    color: '#ffffff',
    fontWeight: '800',
  },
  providerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  providerBtnText: {
    color: '#0b2a4a',
    fontWeight: '800',
    fontSize: 13,
  },
  loginBtn: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  loginBtnText: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 14,
    fontWeight: '500',
  },
});

export default IntentScreen;
