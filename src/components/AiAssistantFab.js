import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, Modal, StyleSheet, Platform, Pressable,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ZC } from '../constants/zencare';
import { api } from '../services/apiClient';
import { useIsFocused } from '@react-navigation/native';
import AiChatScreen from '../screens/shared/AiChatScreen';
import useWakeWord from './voice/useWakeWord';

/**
 * Floating entry point to the AI assistant.
 *
 * Sits above the dashboard so help is one tap away rather than buried in the
 * drawer. It hides itself entirely when AI is unavailable — a button that
 * opens a sheet saying "not available" is worse than no button.
 *
 * The label is always visible on first render rather than an unexplained
 * sparkle: a patient should know what they are tapping before they tap it.
 */
export default function AiAssistantFab({ clinician = false, bottom = 24, careService = null, wakeWord = false, brand = false }) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(false);
  // What was said after "Hi Nessa", handed to the assistant as its first question.
  const [wakeQuestion, setWakeQuestion] = useState(null);
  const focused = useIsFocused();
  // "Hi Nessa" does not open the chat sheet: the voice orb rises at the bottom
  // of the screen over the dashboard, like Siri, and the conversation is spoken.
  const [orb, setOrb] = useState(null);
  const { listening } = useWakeWord({
    active: wakeWord && available && focused && !open && !orb,
    onWake: (text) => setOrb({ text, at: Date.now() }),
  });
  const close = () => { setOpen(false); setWakeQuestion(null); };
  const closeOrb = () => setOrb(null);
  // From the orb to the full chat (asked for, or needed: consent, typing).
  // carry === true: talking was not possible, so the question said to the orb is asked in the chat.
  const orbToFull = (carry) => { const q = carry === true ? orb : null; setOrb(null); setWakeQuestion(q); setOpen(true); };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await api('/api/v1/ai/status');
        if (!cancelled) setAvailable(Boolean(s?.available));
      } catch {
        if (!cancelled) setAvailable(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!available) return null;

  return (
    <>
      <TouchableOpacity
        style={[styles.fab, { bottom }, brand && styles.fabBrand]}
        onPress={() => setOpen(true)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={clinician ? 'Open AI clinical assistant' : 'Open AI health assistant'}
      >
        {brand ? (
          <LinearGradient colors={['#4fae66', '#2a7440']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={styles.fabFill} />
        ) : null}
        <Ionicons name={brand ? 'chatbubble-ellipses' : 'sparkles'} size={brand ? 24 : 18} color="#ffffff" />
        <Text style={[styles.fabText, brand && styles.fabTextBrand]}>{clinician ? 'AI Assistant' : listening ? 'Say "Hi Nessa"' : 'Ask Nessa'}</Text>
      </TouchableOpacity>

      <Modal visible={!!orb} transparent animationType="fade" onRequestClose={closeOrb} statusBarTranslucent>
        <Pressable style={styles.orbBackdrop} onPress={closeOrb} accessibilityLabel="Close Nessa">
          <LinearGradient colors={['rgba(15,23,42,0)', 'rgba(15,23,42,0.35)']} style={StyleSheet.absoluteFill} />
        </Pressable>
        <View style={styles.orbSheet}>
          <BlurView intensity={70} tint="light" style={StyleSheet.absoluteFill} />
          <View style={styles.orbHandle} />
          {orb ? (
            <AiChatScreen compact careService={careService} startInVoice initialQuestion={orb}
              onLeave={closeOrb} onOpenFull={orbToFull} />
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={close}
      >
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>
            {clinician ? 'NessaHub Clinical Assistant' : 'NessaHub Assistant'}
          </Text>
          <TouchableOpacity onPress={close} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Ionicons name="close" size={24} color={ZC.ink2} />
          </TouchableOpacity>
        </View>
        <View style={styles.sheetBody}>
          <AiChatScreen clinician={clinician} careService={careService} onLeave={close}
            startInVoice={!clinician} initialQuestion={wakeQuestion} />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: ZC.accent,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 999,
    // Raised, so it reads as floating above the content rather than part of it.
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  // The therapy client's Home: NessaHub green with a bright edge.
  fabBrand: { backgroundColor: '#2a7440', right: 12, paddingVertical: 14, paddingHorizontal: 20, borderWidth: 2, borderColor: '#ffffff' },
  fabFill: { ...StyleSheet.absoluteFillObject, borderRadius: 999 },
  fabTextBrand: { fontSize: 16 },
  fabText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 18 : 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(13,13,13,0.12)',
    backgroundColor: '#ffffff',
  },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: ZC.ink },
  sheetBody: { flex: 1 },
  orbBackdrop: { flex: 1 },
  orbSheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: 'hidden',
    backgroundColor: Platform.OS === 'android' ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.55)',
    paddingBottom: Platform.OS === 'ios' ? 30 : 16, paddingTop: 8, maxHeight: '62%',
  },
  orbHandle: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(15,23,42,0.18)', marginBottom: 4 },
});
