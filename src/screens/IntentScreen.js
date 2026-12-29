import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  StatusBar,
  ScrollView,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Glass, { glassPane, glassShadow, INK, LEAF } from '../components/PublicGlass';
import NessaHubHeartLogo from '../components/NessaHubHeartLogo';
import { CardArt, HomeWaves, TalkIcon } from '../components/HomeWaves';
import TherapyTypeModal from '../components/TherapyTypeModal';
import { clearFlow, updateFlow } from '../services/medpsychFlow';
import { PROVIDER_PORTAL_LINKS } from '../constants/providerPortal';

const DOCTOR_RATIO = 900 / 1152;

const INTENT_OPTIONS = [
  {
    key: 'therapy',
    title: 'Psychiatry',
    sub: 'Mental health',
    icon: 'brain',
    colors: ['#3cc27a', '#0f8f49'],
    art: 'mind',
  },
  {
    key: 'medical',
    title: 'Doctor',
    sub: 'Medical care',
    icon: 'stethoscope',
    colors: ['#6fb1ff', '#2f7ff0'],
    art: 'doctor',
  },
  // Home Care is parked, not removed — the module, its navigator and its
  // screens are untouched, so restoring this entry brings it straight back.
  // {
  //   key: 'homecare',
  //   title: 'Home-Care',
  //   sub: 'At-home support',
  //   emoji: '🏠',
  //   colors: ['#ffb067', '#d9701a'],
  // },
  {
    key: 'medpsych',
    title: 'Psychology & Counseling',
    sub: 'Talking therapy',
    colors: ['#ffcf4d', '#f39a12'],
    art: 'talk',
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
    colors: ['#3cc27a', '#0f8f49'],
    art: 'review',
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
  // The dark clock and battery are set only here; this screen stays mounted under the others.
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, 520); // on a tablet the content stays phone-wide, in the middle
  // Where the cards begin: lower on tall phones, higher on short ones, never over the headline.
  const heroH = Math.max(insets.top + 236, Math.min(w * 0.93, height * 0.43));
  const doctorH = heroH - insets.top - 22 + 62; // her coat fades out behind the first cards
  const doctorW = doctorH * DOCTOR_RATIO;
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
    <View style={styles.bg}>
      {focused ? <StatusBar barStyle="dark-content" /> : null}
      <HomeWaves width={width} height={height} />
      {/* Scrolls only when the screen is too short for everything (small phones,
          large text). */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.page, { width: w, minHeight: height, paddingBottom: insets.bottom + 30 }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <Image
          source={require('../../assets/home-doctor.webp')}
          style={{ position: 'absolute', top: insets.top + 22, right: -doctorW * 0.1, width: doctorW, height: doctorH }}
          accessible={false}
        />

        <View style={{ height: heroH, paddingTop: insets.top + 12 }}>
          <View style={{ marginLeft: -4 }}><NessaHubHeartLogo width={Math.min(w * 0.46, 200)} tagline={false} /></View>
          <View style={styles.headline}>
            <Text style={[styles.title, { fontSize: w * 0.082, lineHeight: w * 0.096 }]} maxFontSizeMultiplier={1.05}>
              Your health,{'\n'}<Text style={styles.titleGreen}>your way.</Text>
            </Text>
            <Text style={styles.sub} maxFontSizeMultiplier={1.15}>What do you need today?</Text>
            <View style={styles.rule} />
          </View>
        </View>

        <View style={styles.cards}>
          {INTENT_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={styles.cardShadow}
              onPress={() => handleSelect(opt.key)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${opt.title}. ${opt.sub}`}
            >
              <View style={styles.card}>
                <Glass />
                <View style={styles.cardArt} pointerEvents="none"><CardArt kind={opt.art} size={opt.art === 'mind' || opt.art === 'doctor' ? 70 : 56} /></View>
                <View style={styles.cardTop}>
                  <LinearGradient colors={opt.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardIcon}>
                    {opt.icon ? <MaterialCommunityIcons name={opt.icon} size={27} color="#fff" /> : <TalkIcon size={28} />}
                  </LinearGradient>
                  <View style={styles.arrow}><Ionicons name="arrow-forward" size={17} color="#1d7a40" /></View>
                </View>
                {/* Capped scaling: with large system text the titles broke
                    mid-word ("Psychiatr / y") in a too-narrow card. */}
                <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={1.15}>{opt.title}</Text>
                <Text style={styles.cardSub} numberOfLines={2} maxFontSizeMultiplier={1.15}>{opt.sub}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.spacer} />

        {/* Healthcare providers apply on the provider portal in the browser. */}
        <TouchableOpacity
          style={styles.providerShadow}
          onPress={() => Linking.openURL(PROVIDER_PORTAL_LINKS.home).catch(() => {})}
          activeOpacity={0.85}
          accessibilityRole="link"
          accessibilityLabel="Healthcare provider? Apply to join NessaHub. Opens onboard.nessahub.com"
        >
          <View style={styles.provider}>
            <Glass />
            <MaterialCommunityIcons name="shield-lock" size={26} color="#1c8f4c" />
            <Text style={styles.providerText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.15}>
              Healthcare provider? <Text style={styles.link}>Join NessaHub</Text>
            </Text>
            <LinearGradient colors={['rgba(108,190,140,0.95)', 'rgba(38,128,74,0.95)']} style={styles.apply}>
              <Text style={styles.applyText} maxFontSizeMultiplier={1.15}>Apply</Text>
              <Ionicons name="open-outline" size={16} color="#fff" />
            </LinearGradient>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.signIn} onPress={() => navigation.navigate('Login')} activeOpacity={0.7} accessibilityRole="button">
          <Text style={styles.signInText} maxFontSizeMultiplier={1.2}>
            Already have an account? <Text style={styles.link}>Sign in</Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>
      <TherapyTypeModal
        visible={showTypeModal}
        onClose={() => setShowTypeModal(false)}
        onSelect={startCounselling}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#e4f7ec' },
  page: { alignSelf: 'center' },
  headline: { flex: 1, justifyContent: 'center', paddingLeft: 16, paddingBottom: 26 },
  title: { fontWeight: '800', letterSpacing: -0.9, color: INK },
  titleGreen: { color: '#17853f' },
  sub: { marginTop: 10, fontSize: 16.5, fontWeight: '500', letterSpacing: -0.2, color: INK },
  rule: { marginTop: 12, width: 56, height: 3.5, borderRadius: 2, backgroundColor: '#17853f' },
  // Two by two: four across left each card too narrow for its title.
  cards: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 11, paddingHorizontal: 12 },
  cardShadow: { width: '48.6%', borderRadius: 24, ...glassShadow },
  card: { flexGrow: 1, minHeight: 130, padding: 14, borderRadius: 24, ...glassPane },
  cardArt: { position: 'absolute', right: 6, bottom: -2 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  cardIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(255,255,255,0.28)' },
  cardTitle: { fontSize: 17, lineHeight: 20.5, fontWeight: '700', letterSpacing: -0.4, color: INK },
  cardSub: { marginTop: 3, fontSize: 13.5, lineHeight: 17, color: '#3d5049' },
  spacer: { flexGrow: 1, minHeight: 16, maxHeight: 34 },
  providerShadow: { marginHorizontal: 12, borderRadius: 27, ...glassShadow },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 54, paddingLeft: 13, paddingRight: 8, borderRadius: 27, ...glassPane },
  providerText: { flex: 1, fontSize: 14, color: INK },
  link: { color: LEAF, fontWeight: '700' },
  apply: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)' },
  applyText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  signIn: { alignSelf: 'center', minHeight: 44, marginTop: 8, paddingHorizontal: 16, justifyContent: 'center' },
  signInText: { fontSize: 15, color: INK },
});

export default IntentScreen;
