import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, TouchableOpacity, StyleSheet, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getStoredToken } from '../services/apiClient';
import HelpCenterModal from './HelpCenterModal';

/**
 * A floating help button on every screen until the person signs in or signs up
 * (welcome, intent, login, sign-up, questionnaires…), matching the website. It
 * opens the help window: Ask Ness and the FAQ.
 *
 * Mounted once beside the navigator. Signed in = a stored session token; that
 * is re-checked on every navigation, so it disappears as soon as an account
 * exists and comes back after sign-out.
 */
const NEVER_ON = new Set(['Faq', 'VideoCallSession']);

const SIZE = 58;
const EDGE = 8;
const SPOT_KEY = 'nessa.loginHelpSpot';

/** Where the person last dropped the button; the same place is used on every screen. */
let dropped = null;

/**
 * Lets the help button be dragged anywhere on the screen. It stays where it is
 * dropped, on every public screen and also the next time; a tap still opens
 * help. Until it is moved, each screen has its own free corner (`start`).
 */
function DraggableSpot({ insets, start, children }) {
  const { width, height } = useWindowDimensions();
  const bounds = useRef(null);
  bounds.current = {
    minX: EDGE,
    maxX: width - SIZE - EDGE,
    minY: insets.top + EDGE,
    maxY: height - insets.bottom - SIZE - EDGE,
  };
  const keepInside = ({ x, y }) => {
    const b = bounds.current;
    return { x: Math.min(b.maxX, Math.max(b.minX, x)), y: Math.min(b.maxY, Math.max(b.minY, y)) };
  };
  const spot = useRef(null);
  if (!spot.current) spot.current = keepInside(dropped || start);
  const pos = useRef(new Animated.ValueXY(spot.current)).current;

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SPOT_KEY).then((raw) => {
      const saved = raw ? JSON.parse(raw) : null;
      if (!alive || !Number.isFinite(saved?.x) || !Number.isFinite(saved?.y)) return;
      dropped = saved;
      spot.current = keepInside(saved);
      pos.setValue(spot.current);
    }).catch(() => {});
    return () => { alive = false; };
  }, [pos]);

  // A rotated or resized screen must not leave the button outside it.
  useEffect(() => {
    spot.current = keepInside(spot.current);
    pos.setValue(spot.current);
  }, [width, height, pos]);

  const pan = useRef(null);
  if (!pan.current) {
    const at = (g) => keepInside({ x: spot.current.x + g.dx, y: spot.current.y + g.dy });
    const drop = (_, g) => {
      spot.current = at(g);
      dropped = spot.current;
      pos.setValue(spot.current);
      AsyncStorage.setItem(SPOT_KEY, JSON.stringify(spot.current)).catch(() => {});
    };
    pan.current = PanResponder.create({
      // Only a real movement is a drag, so a tap reaches the button.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.hypot(g.dx, g.dy) > 6,
      onPanResponderMove: (_, g) => pos.setValue(at(g)),
      onPanResponderRelease: drop,
      onPanResponderTerminate: drop,
      onPanResponderTerminationRequest: () => false,
    });
  }

  return (
    <Animated.View
      {...pan.current.panHandlers}
      style={{ position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE, transform: pos.getTranslateTransform() }}
    >
      {children}
    </Animated.View>
  );
}

export default function PublicHelpFab({ navigationRef }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [route, setRoute] = useState(null);
  const [signedIn, setSignedIn] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const sync = async () => {
      const name = navigationRef.current?.getCurrentRoute?.()?.name || null;
      const token = await getStoredToken().catch(() => null);
      if (!alive) return;
      setRoute(name);
      setSignedIn(Boolean(token));
    };
    // The container ref can be empty on the first pass; keep trying briefly.
    let unsub = null;
    const attach = () => {
      if (unsub || !navigationRef.current?.addListener) return;
      unsub = navigationRef.current.addListener('state', sync);
      sync();
    };
    attach();
    const t = setInterval(() => { attach(); if (unsub) clearInterval(t); }, 300);
    return () => { alive = false; clearInterval(t); unsub?.(); };
  }, [navigationRef]);

  if (signedIn || !route || NEVER_ON.has(route)) return null;

  // On the first two screens the button is clear glass, like the cards beneath it.
  const glass = route === 'Intent' || route === 'Welcome';

  // A free corner on each screen: beside the logo on the glass ones, whose cards
  // fill the bottom; low on the right at sign-in; low on the left elsewhere.
  const start = glass ? { x: width - SIZE - 14, y: insets.top + 8 }
    : route === 'Login' ? { x: width, y: height }
      : { x: 18, y: height - SIZE - Math.max(insets.bottom, 16) - (route === 'IntroHome' ? 12 : 84) };

  const button = (
    <TouchableOpacity
      onPress={() => setOpen(true)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Help: ask Ness or read the FAQ"
      style={[s.fab, glass && s.fabGlass]}
    >
      <LinearGradient
        colors={glass ? ['rgba(104,196,140,0.82)', 'rgba(34,122,68,0.82)'] : ['#5a9a6d', '#2f5e3f']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.disc, glass && s.discGlass]}>
        <Ionicons name="chatbubble-ellipses" size={26} color="#fff" />
      </LinearGradient>
      <View style={[s.dot, glass && s.dotGlass]}><Ionicons name="help" size={12} color="#fff" /></View>
    </TouchableOpacity>
  );

  return (
    <>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
        <DraggableSpot key={route} insets={insets} start={start}>{button}</DraggableSpot>
      </View>
      <HelpCenterModal visible={open} onClose={() => setOpen(false)} audience="visitor" />
    </>
  );
}

const s = StyleSheet.create({
  fab: {
    width: SIZE, height: SIZE, borderRadius: SIZE / 2,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10,
  },
  disc: { flex: 1, borderRadius: 29, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
  fabGlass: { shadowColor: '#14532d', shadowOpacity: 0.18, elevation: 0 },
  discGlass: { borderColor: 'rgba(255,255,255,0.75)' },
  dotGlass: { backgroundColor: '#d3222f' },
  dot: {
    position: 'absolute', top: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#b8860b',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff',
  },
});
