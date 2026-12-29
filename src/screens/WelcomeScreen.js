import React from 'react';
import { Image, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Glass, { glassPane, glassShadow, INK, LEAF } from '../components/PublicGlass';
import { TherapyArt } from '../components/HomeWaves';
import NessaHubHeartLogo from '../components/NessaHubHeartLogo';

const THERAPY_TYPES = [
  { key: 'individual', title: 'Individual', label: 'For myself' },
  { key: 'couples', title: 'Couples', label: 'For me and\nmy partner' },
  { key: 'teen', title: 'Teen', label: 'For my child' },
];

const TypeIcon = ({ kind }) => {
  if (kind === 'teen') return <MaterialCommunityIcons name="face-man" size={31} color="#fff" />;
  if (kind === 'individual') return <Ionicons name="person" size={24} color="#fff" />;
  return (
    <View style={styles.pair}>
      <Ionicons name="person" size={20} color="#fff" />
      <Ionicons name="person" size={20} color="#fff" />
      <Ionicons name="heart" size={12} color="#e23a4e" style={styles.pairHeart} />
    </View>
  );
};

const WelcomeScreen = ({ navigation }) => {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, 520); // on a tablet the content stays phone-wide, in the middle

  const handleStart = async (type) => {
    try {
      // Clear any existing data and start fresh (matching web version)
      await AsyncStorage.multiRemove([
        'th.onboard',
        'th.subscription',
        'th.match',
        'th.parentInfo',
        'th.childInfo',
        'th.parentConsent',
        'th.coupleId',
        'th.couplePartnerRole',
        'th.coupleInviteToken',
      ]);

      if (type === 'teen') {
        navigation.navigate('ParentGuardianInfo');
        return;
      }

      if (type === 'couples') {
        navigation.navigate('CoupleInitiation');
        return;
      }

      // Individual — standard questionnaire
      // Save therapy type to AsyncStorage (matching web localStorage)
      const data = { 
        therapyType: type, 
        startedAt: new Date().toISOString() 
      };
      await AsyncStorage.setItem('th.onboard', JSON.stringify(data));
      
      navigation.navigate('Questionnaire', { therapyType: type });
    } catch (error) {
      console.error('Error saving therapy type:', error);
      // Still navigate even if save fails
      if (type === 'teen') {
        navigation.navigate('ParentGuardianInfo');
      } else if (type === 'couples') {
        navigation.navigate('CoupleInitiation');
      } else {
        navigation.navigate('Questionnaire', { therapyType: type });
      }
    }
  };

  return (
    <View style={styles.bg}>
      {focused ? <StatusBar barStyle="dark-content" /> : null}
      {/* A warm, near-white ground: the green belongs to the picture, icons and links. */}
      <LinearGradient colors={['#fffdf9', '#faf7f1', '#f3eee4']} style={StyleSheet.absoluteFill} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width: w, alignSelf: 'center', minHeight: height, paddingBottom: insets.bottom + 34 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <Image
          source={require('../../assets/therapy-stones.webp')}
          style={{ position: 'absolute', top: insets.top - 59, left: (w - width) / 2, width, height: width * (1180 / 1118) }}
          accessible={false}
        />

        <View style={{ paddingTop: insets.top + 12, marginLeft: -4 }}>
          <NessaHubHeartLogo width={Math.min(w * 0.46, 200)} tagline={false} />
        </View>
        <View style={styles.headline}>
          <Text style={[styles.title, { fontSize: w * 0.082, lineHeight: w * 0.097 }]} maxFontSizeMultiplier={1.05}>
            You deserve{'\n'}to be <Text style={styles.happy}>happy</Text>
          </Text>
          <View style={styles.rule} />
          <Text style={styles.ask} maxFontSizeMultiplier={1.15}>What type of therapy{'\n'}are you looking for?</Text>
        </View>

        <View style={styles.types}>
          {THERAPY_TYPES.map((t) => (
            <TouchableOpacity
              key={t.key}
              style={styles.typeShadow}
              onPress={() => handleStart(t.key)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${t.title}. ${t.label.replace('\n', ' ')}`}
            >
              <View style={styles.type}>
                <Glass />
                <View style={styles.typeArt} pointerEvents="none"><TherapyArt kind={t.key} width={(w - 44) / 3} /></View>
                <LinearGradient colors={['#5cb583', '#2c8a53']} style={styles.typeIcon}><TypeIcon kind={t.key} /></LinearGradient>
                <Text style={styles.typeTitle} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{t.title}</Text>
                <Text style={styles.typeLabel} maxFontSizeMultiplier={1.1}>{t.label}</Text>
                <View style={styles.arrow}><Ionicons name="arrow-forward" size={16} color={INK} /></View>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={[styles.block, styles.r27]} onPress={() => navigation.navigate('Login')} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Already have an account? Login">
          <View style={[styles.login, styles.r27]}>
            <Glass />
            <View style={styles.loginIcon}><Ionicons name="person-outline" size={21} color={INK} /></View>
            <Text style={styles.loginText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
              Already have an account?  <Text style={styles.link}>Login</Text>
            </Text>
            <Ionicons name="chevron-forward" size={20} color={INK} />
          </View>
        </TouchableOpacity>

        <View style={[styles.block, styles.r24]}>
          <View style={[styles.hill, styles.r24, { height: (w - 24) * 0.47 }]}>
            <Image source={require('../../assets/therapy-hill.webp')} style={styles.hillImage} resizeMode="cover" accessible={false} />
            <TouchableOpacity
              style={styles.doctorLink}
              onPress={() => navigation.navigate('Intent')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Looking for a medical doctor instead?"
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <View style={styles.heart}><Ionicons name="heart-outline" size={18} color={INK} /></View>
              <Text style={styles.doctorLinkText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.05}>Looking for a medical doctor instead?</Text>
            </TouchableOpacity>
            <View style={styles.hillText}>
              <Text style={styles.hillTitle} maxFontSizeMultiplier={1.1}>Therapy that{'\n'}<Text style={styles.link}>comes to you.</Text></Text>
              <View style={styles.online}><View style={styles.dot} /><Text style={styles.onlineText} maxFontSizeMultiplier={1.1}>100% online</Text></View>
            </View>
          </View>
        </View>

        {/* Only what is true on the day it is read: no counts of any kind. */}
        <View style={[styles.block, styles.r24]}>
          <View style={[styles.facts, styles.r24]}>
            <Glass />
            <View style={styles.fact}>
              <Text style={styles.factBig} maxFontSizeMultiplier={1.1}>Your way</Text>
              <View style={styles.factRow}><Ionicons name="videocam" size={21} color="#2c8a53" /><Text style={styles.factText} maxFontSizeMultiplier={1.1}>Video, audio{'\n'}or chat</Text></View>
            </View>
            <View style={styles.divider} />
            <View style={styles.fact}>
              <Text style={styles.factBig} maxFontSizeMultiplier={1.1}>Licensed</Text>
              <View style={styles.factRow}><Ionicons name="checkmark-circle" size={21} color="#2c8a53" /><Text style={styles.factText} maxFontSizeMultiplier={1.1}>Trained mental{'\n'}health experts</Text></View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#faf7f1' },
  r24: { borderRadius: 24 },
  r27: { borderRadius: 27 },
  headline: { marginTop: 20, paddingLeft: 16 },
  title: { fontWeight: '700', letterSpacing: -0.9, color: INK },
  happy: { color: LEAF, fontWeight: '800' },
  rule: { marginTop: 11, width: 54, height: 3.5, borderRadius: 2, backgroundColor: LEAF },
  ask: { marginTop: 11, fontSize: 16, lineHeight: 21, fontWeight: '500', letterSpacing: -0.2, color: INK },
  types: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, marginTop: 20 },
  typeShadow: { flex: 1, borderRadius: 20, ...glassShadow },
  type: { flexGrow: 1, minHeight: 176, alignItems: 'center', paddingTop: 13, paddingBottom: 12, paddingHorizontal: 4, borderRadius: 20, ...glassPane },
  typeArt: { position: 'absolute', left: 0, bottom: -2 },
  typeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1.6, borderColor: 'rgba(255,255,255,0.8)' },
  pair: { flexDirection: 'row', paddingTop: 6 },
  pairHeart: { position: 'absolute', top: -3, left: 14 },
  typeTitle: { marginTop: 8, fontSize: 16.5, fontWeight: '700', letterSpacing: -0.3, color: INK },
  typeLabel: { marginTop: 3, fontSize: 13, lineHeight: 16, textAlign: 'center', color: '#3d5049' },
  arrow: { width: 30, height: 30, marginTop: 'auto', borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.95)', backgroundColor: 'rgba(255,255,255,0.5)' },
  block: { marginHorizontal: 12, marginTop: 14, ...glassShadow },
  login: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 54, paddingLeft: 8, paddingRight: 16, ...glassPane },
  loginIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.45)' },
  loginText: { flex: 1, fontSize: 15, color: INK },
  link: { color: LEAF, fontWeight: '700' },
  hill: { ...glassPane },
  hillImage: { position: 'absolute', width: '100%', height: '100%' },
  doctorLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 7, marginTop: 9, marginRight: 12, maxWidth: '76%' },
  heart: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.5)' },
  doctorLinkText: { flexShrink: 1, fontSize: 12.5, color: INK, textDecorationLine: 'underline' },
  hillText: { position: 'absolute', left: '47%', right: 8, bottom: 16 },
  hillTitle: { fontSize: 20, lineHeight: 24, fontWeight: '800', letterSpacing: -0.5, color: INK },
  online: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, marginTop: 9, paddingHorizontal: 12, height: 28, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(255,255,255,0.5)' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2c8a53' },
  onlineText: { fontSize: 13, fontWeight: '500', color: INK },
  facts: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, ...glassPane },
  fact: { flex: 1, paddingLeft: 22 },
  factBig: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, color: LEAF },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 4 },
  factText: { fontSize: 13, lineHeight: 16.5, color: '#3d5049' },
  divider: { width: 1.2, height: '80%', backgroundColor: 'rgba(44,138,83,0.45)' },
});

export default WelcomeScreen;
