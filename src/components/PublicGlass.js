import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

/** The look shared by the screens people see before they sign in. */
export const INK = '#1c2f38';
export const LEAF = '#17773a';

/** Soft lift for a glass pane; goes on the wrapper, because the pane itself clips. */
export const glassShadow = { shadowColor: '#14532d', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 7 } };

/** Goes on the pane, together with its own borderRadius. */
export const glassPane = { borderWidth: 1.6, borderColor: 'rgba(255,255,255,0.85)', overflow: 'hidden' };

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
