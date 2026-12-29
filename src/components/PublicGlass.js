import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

/** The look shared by the screens people see before they sign in. */
export const INK = '#1c2f38';
export const LEAF = '#17773a';

/** Soft lift for a glass pane; goes on the wrapper, because the pane itself clips. */
export const glassShadow = { shadowColor: '#14532d', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 7 } };

/** Goes on the pane, together with its own borderRadius. */
export const glassPane = { borderWidth: 1.6, borderColor: 'rgba(255,255,255,0.85)', overflow: 'hidden' };

/** Cards and rows on the white part of the page: a light green tint and a clear edge, so each reads as a button. */
export const tintPane = { borderWidth: 1.5, borderColor: '#b5dfc4', backgroundColor: '#ebf8f0', overflow: 'hidden' };

/** The white lower part of the page, edge to edge even on a tablet, where the content stays `w` wide. */
export function WhiteSheet({ width, w, paddingBottom, children }) {
  const side = (width - w) / 2;
  return <View style={[sheet.sheet, { marginHorizontal: -side, paddingHorizontal: side, paddingBottom }]}>{children}</View>;
}

/** "Already have an account? Sign in", as a button nobody can miss. */
export function SignInBar({ action, onPress }) {
  return (
    <TouchableOpacity style={sheet.barShadow} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={`Already have an account? ${action}`}>
      <LinearGradient colors={['#2f8f56', '#1b6d3c']} style={sheet.bar}>
        <Ionicons name="person-circle-outline" size={26} color="#fff" />
        <Text style={sheet.barText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>
          Already have an account?  <Text style={sheet.barAction}>{action}</Text>
        </Text>
        <Ionicons name="arrow-forward" size={20} color="#fff" />
      </LinearGradient>
    </TouchableOpacity>
  );
}

const sheet = StyleSheet.create({
  sheet: { flexGrow: 1, paddingTop: 16, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: '#ffffff' },
  barShadow: { marginHorizontal: 12, marginTop: 14, borderRadius: 27, ...glassShadow },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 54, paddingLeft: 14, paddingRight: 18, borderRadius: 27 },
  barText: { flex: 1, fontSize: 15, color: '#ffffff' },
  barAction: { fontWeight: '800' },
});

/** A clear pane: what is behind it shows through, blurred, with light along the top. */
export default function Glass() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <BlurView
        intensity={22}
        tint="light"
        experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(255,255,255,0.46)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0.24)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
