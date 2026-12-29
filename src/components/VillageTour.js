import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Line, Path, Polygon } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The houses, clockwise from the top. x and y are percentages of the picture. Same tour as the website's. */
const HOUSES = [
  { key: 'ai', label: 'Ness AI', icon: 'creation', color: '#7a46d8', tint: '#efe7fd', x: 50, y: 13 },
  { key: 'therapy', label: 'Therapy', icon: 'hand-heart', color: '#2c8a4e', tint: '#dff4e6', x: 80, y: 27 },
  { key: 'medical', label: 'Doctors', icon: 'stethoscope', color: '#1e6bb8', tint: '#e0edfa', x: 87, y: 57 },
  { key: 'pharmacy', label: 'Pharmacy', icon: 'pill', color: '#c8406a', tint: '#fce4ec', x: 67, y: 82 },
  { key: 'lab', label: 'Lab', icon: 'flask', color: '#0c8584', tint: '#d9f3f2', x: 33, y: 82 },
  { key: 'scan', label: 'Scans', icon: 'radiology-box', color: '#4a55c9', tint: '#e5e7fb', x: 13, y: 57 },
  { key: 'insurance', label: 'Insurance', icon: 'umbrella', color: '#b8660b', tint: '#fdeed5', x: 20, y: 27 },
];

/** One step per house, with a beginning and an end. Every line is something the system does today. */
const STEPS = [
  { title: 'Welcome to your health village', body: 'In a village, everyone who can help you lives close by. NessaHub brings them together, with you in the middle.',
    points: [['account-group', 'One account for all your care'], ['shield-check', 'Your record is private, and every access is logged']] },
  { house: 'ai', title: 'Ness, your guide', body: 'Ask Ness anything about NessaHub, day or night. Tell it how you feel and it checks for emergency warning signs.',
    points: [['message-text', 'Answers in plain words'], ['shield-check', 'Ness helps. A licensed person decides']] },
  { house: 'therapy', title: 'Someone to talk to', body: 'Meet a licensed therapist by video, audio or chat. Come alone, with your partner, or for your teenager.',
    points: [['book-open-variant', 'A private journal, moods and goals'], ['brain', 'Psychiatry, when medicine can help']] },
  { house: 'medical', title: 'A doctor, from home', body: 'Book a licensed doctor and talk by video. Your history and vitals are already there when the call begins.',
    points: [['file-search', 'A second opinion before you decide'], ['calendar-check', 'Follow-up stays in the same place']] },
  { house: 'pharmacy', title: 'Your medicine, ready', body: 'Your prescription is checked against your allergies and other medicines, then sent to a pharmacy branch.',
    points: [['key-variant', 'Show your pickup code to collect'], ['bell-ring', 'Reminders when a dose is due']] },
  { house: 'lab', title: 'Tests that find their way back', body: 'Your doctor sends the request to a licensed laboratory, and the result returns to them.',
    points: [['stethoscope', 'Your doctor reviews it first'], ['folder-heart', 'Then it joins your health record']] },
  { house: 'scan', title: 'Scans, the same simple way', body: 'Imaging requests go to a licensed scan centre. The report comes back to the doctor who asked for it.',
    points: [['clipboard-check', 'The order and the report in one place'], ['folder-heart', 'Kept beside your lab results']] },
  { house: 'insurance', title: 'Your cover, handled', body: 'If your insurer works with us, your cover is checked and claims are sent for you.',
    points: [['umbrella', 'Add your insurance once'], ['wallet', 'No insurance? Use mobile money or card']] },
  { all: true, title: 'One village, working together', body: 'Everyone who looks after you works from the same record, so you never start again.',
    story: [['stethoscope', '#1e6bb8', 'You talk to a doctor or therapist'], ['storefront', '#c8406a', 'The pharmacy prepares your medicine'], ['flask', '#0c8584', 'Lab and scan results come back'], ['umbrella', '#b8660b', 'Your insurance is taken care of'], ['creation', '#7a46d8', 'Ness is there in between']] },
];
const LAST = STEPS.length - 1;
const HOUSE_PATH = 'M36 5 C38 5 40 6 41.6 7.4 L63 25.4 C66 28 67.5 31 67.5 35 V60 C67.5 67 63.5 71 56.5 71 H15.5 C8.5 71 4.5 67 4.5 60 V35 C4.5 31 6 28 9 25.4 L30.4 7.4 C32 6 34 5 36 5 Z';
const RING = HOUSES.map((h) => `${h.x},${h.y}`).join(' ');

function House({ house, size, on, dim, onPress }) {
  const grow = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.spring(grow, { toValue: on ? 1 : 0, friction: 6, tension: 90, useNativeDriver: true }).start(); }, [on, grow]);
  const w = size * 0.165;
  const box = size * 0.26;
  return (
    <Animated.View style={{ position: 'absolute', zIndex: on ? 2 : 1, left: (size * house.x) / 100 - box / 2, top: (size * house.y) / 100 - w * 0.75, width: box, opacity: dim ? 0.5 : 1, transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.26] }) }] }}>
      <TouchableOpacity style={s.house} onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`About ${house.label}`} accessibilityState={{ selected: on }}>
        <View style={{ width: w, height: w * 1.056 }}>
          <Svg width={w} height={w * 1.056} viewBox="0 0 72 76"><Path d={HOUSE_PATH} fill={on ? house.color : house.tint} stroke="#fff" strokeWidth={3} /></Svg>
          <View style={s.houseIcon}><MaterialCommunityIcons name={house.icon} size={w * 0.48} color={on ? '#fff' : house.color} /></View>
        </View>
        <Text style={s.houseLabel} numberOfLines={1} maxFontSizeMultiplier={1}>{house.label}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

/** The welcome tour: a small village of services, one short page at a time. */
export default function VillageTour({ visible, onClose, onFinish }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const still = useRef(false);
  const slide = useRef(new Animated.Value(0)).current;
  const x = STEPS[step];
  const active = HOUSES.find((h) => h.key === x.house);
  const color = active?.color || '#2f7d43';
  const tint = active?.tint || '#e3f5e9';
  const nextLabel = step === 0 ? 'Take the tour' : step === LAST ? 'Get care now' : 'Next';
  const cardW = Math.min(width - 24, 460);
  const room = height - insets.top - insets.bottom;
  const map = Math.min(cardW - 24, room * 0.41, 340);

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((v) => { still.current = v; }).catch(() => {}); }, []);
  useEffect(() => { if (visible) setStep(0); }, [visible]);
  useEffect(() => {
    slide.setValue(still.current ? 1 : 0);
    Animated.timing(slide, { toValue: 1, duration: 340, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [step, visible, slide]);

  // The words only scroll when they do not fit (small phones, large text). Otherwise the
  // scroll area would take the touch and a sideways swipe would never turn the page.
  const [fit, setFit] = useState({ box: 0, words: 0 });
  // A sideways swipe turns the page.
  const from = useRef(null);
  const touchStart = (e) => { from.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; };
  const touchEnd = (e) => {
    if (!from.current) return;
    const dx = e.nativeEvent.pageX - from.current.x;
    const dy = e.nativeEvent.pageY - from.current.y;
    from.current = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.6) setStep((v) => Math.max(0, Math.min(LAST, v + (dx < 0 ? 1 : -1))));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[s.back, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[s.card, { width: cardW, maxHeight: room - 16 }]} onTouchStart={touchStart} onTouchEnd={touchEnd}>
          <LinearGradient colors={['#eaf3fd', '#f1f7ee', '#fdf3e4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.map}>
            <View style={{ width: map, height: map }}>
              <Svg width={map} height={map} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
                <Polygon points={RING} fill="none" stroke={x.all ? '#9fb4c4' : '#d0d9e0'} strokeWidth={0.8} strokeLinecap="round" strokeDasharray={x.all ? '2.4 2' : '0.1 2'} />
                {HOUSES.map((h) => {
                  const on = x.all || h.key === x.house;
                  return <Line key={h.key} x1={50} y1={50} x2={h.x} y2={h.y} stroke={on ? h.color : '#d0d9e0'} strokeWidth={on ? 1.1 : 0.8} strokeLinecap="round" strokeDasharray={on ? '2.4 2' : '0.1 2'} />;
                })}
              </Svg>
              <View style={[s.you, { width: map * 0.25, height: map * 0.25, borderRadius: map * 0.125, left: map * 0.375, top: map * 0.375 }]}>
                <MaterialCommunityIcons name="heart-pulse" size={map * 0.1} color={color} />
                <Text style={s.youText} maxFontSizeMultiplier={1}>You</Text>
              </View>
              {HOUSES.map((h) => (
                <House key={h.key} house={h} size={map} on={h.key === x.house} dim={!!x.house && h.key !== x.house} onPress={() => setStep(STEPS.findIndex((q) => q.house === h.key))} />
              ))}
            </View>
          </LinearGradient>
          <TouchableOpacity style={s.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the tour" hitSlop={8}><Ionicons name="close" size={22} color="#33434c" /></TouchableOpacity>

          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.copy} showsVerticalScrollIndicator={false} bounces={false}
            scrollEnabled={fit.words > fit.box + 1} onLayout={(e) => { const h = e.nativeEvent.layout.height; setFit((f) => ({ ...f, box: h })); }}
            onContentSizeChange={(_, h) => setFit((f) => ({ ...f, words: h }))}>
            <Animated.View style={{ opacity: slide, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>
              <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={1.2}>{x.title}</Text>
              <Text style={s.body} maxFontSizeMultiplier={1.3}>{x.body}</Text>
              {(x.points || []).map(([icon, text]) => (
                <View key={text} style={s.point}>
                  <View style={[s.pointIcon, { backgroundColor: tint }]}><MaterialCommunityIcons name={icon} size={21} color={color} /></View>
                  <Text style={s.pointText} maxFontSizeMultiplier={1.2}>{text}</Text>
                </View>
              ))}
              {x.story ? <View style={s.story}>
                <View style={s.storyLine} />
                {x.story.map(([icon, c, text]) => (
                  <View key={text} style={s.storyRow}>
                    <View style={[s.storyIcon, { backgroundColor: c }]}><MaterialCommunityIcons name={icon} size={15} color="#fff" /></View>
                    <Text style={s.storyText} maxFontSizeMultiplier={1.2}>{text}</Text>
                  </View>
                ))}
              </View> : null}
            </Animated.View>
          </ScrollView>

          <View style={s.foot}>
            <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1 }}><View style={[s.fill, { width: `${((step + 1) / STEPS.length) * 100}%`, backgroundColor: color }]} /></View>
            <View style={s.actions}>
              {step === 0
                ? <TouchableOpacity style={s.skip} onPress={onClose} accessibilityRole="button"><Text style={s.skipText} maxFontSizeMultiplier={1.2}>Skip</Text></TouchableOpacity>
                : <TouchableOpacity style={s.prev} onPress={() => setStep(step - 1)} accessibilityRole="button" accessibilityLabel="Back"><Ionicons name="arrow-back" size={21} color="#26363f" /></TouchableOpacity>}
              <TouchableOpacity style={[s.next, { backgroundColor: color, shadowColor: color }]} onPress={() => (step < LAST ? setStep(step + 1) : onFinish())} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={nextLabel}>
                <Text style={s.nextText} maxFontSizeMultiplier={1.2}>{nextLabel}</Text>
                <Ionicons name="arrow-forward" size={19} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,28,38,0.42)' },
  card: { borderRadius: 32, overflow: 'hidden', backgroundColor: '#fff' },
  map: { alignItems: 'center', paddingTop: 10, paddingBottom: 2 },
  you: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderWidth: 5, borderColor: 'rgba(255,255,255,0.7)', boxShadow: '0px 10px 22px rgba(30,50,70,0.18)' },
  youText: { fontSize: 13, fontWeight: '700', color: '#17242c' },
  house: { alignItems: 'center' },
  houseIcon: { position: 'absolute', left: 0, right: 0, top: '24%', bottom: '8%', alignItems: 'center', justifyContent: 'center' },
  houseLabel: { marginTop: 1, paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.9)', fontSize: 11.5, lineHeight: 16, fontWeight: '600', color: '#26363f' },
  close: { position: 'absolute', right: 12, top: 12, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', boxShadow: '0px 4px 12px rgba(30,50,70,0.14)' },
  copy: { paddingHorizontal: 22, paddingTop: 18, minHeight: 262 },
  title: { fontSize: 25, lineHeight: 29, fontWeight: '800', letterSpacing: -0.7, color: '#17242c' },
  body: { marginTop: 8, fontSize: 15.5, lineHeight: 22, color: '#47565f' },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  pointIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pointText: { flex: 1, fontSize: 15, lineHeight: 19, fontWeight: '600', color: '#17242c' },
  story: { marginTop: 8 },
  storyLine: { position: 'absolute', left: 13, top: 16, bottom: 14, width: 2, backgroundColor: '#e2e8ec' },
  storyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 5 },
  storyIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  storyText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: '#17242c' },
  foot: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 18 },
  bar: { height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: '#e9eef1' },
  fill: { height: '100%', borderRadius: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  skip: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 12 },
  skipText: { fontSize: 16, fontWeight: '600', color: '#47565f' },
  prev: { width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: '#d7dfe4', alignItems: 'center', justifyContent: 'center' },
  next: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingHorizontal: 24, borderRadius: 26, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 7 } },
  nextText: { fontSize: 16.5, fontWeight: '700', color: '#fff' },
});
