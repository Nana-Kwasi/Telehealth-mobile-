import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { resolveFileUrl } from '../utils/mediaUrl';
import ClinicianStatusBadge from './ClinicianStatusBadge';

const INK = '#10233b';

export function PersonPhoto({ name, photo, size = 64, color = '#1e6bb8' }) {
  const [broken, setBroken] = useState(false);
  const letters = String(name || '').replace(/^dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  return (
    <View style={[s.photo, { width: size, height: size, borderRadius: size / 2 }]}>
      {photo && !broken
        ? <Image source={{ uri: resolveFileUrl(photo) }} style={{ width: size - 6, height: size - 6, borderRadius: size / 2 }} onError={() => setBroken(true)} />
        : <View style={[s.letters, { width: size - 6, height: size - 6, borderRadius: size / 2, backgroundColor: `${color}1c` }]}><Text style={{ fontSize: size * 0.32, fontWeight: '800', color }}>{letters}</Text></View>}
    </View>
  );
}

/** The glass look, laid behind a card's contents. */
export const GlassSheen = ({ color = '#1e6bb8' }) => (
  <LinearGradient colors={['rgba(255,255,255,0.98)', 'rgba(255,255,255,0.72)', `${color}12`]} locations={[0, 0.6, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 24 }]} pointerEvents="none" />
);

/** The clear glass card with the person looking after you, and what you do with them most. */
export default function CareCardMobile({ label, name, role, photo, status, onOpen, actions, color = '#1e6bb8', style }) {
  return (
    <View style={[s.card, style]}>
      <GlassSheen color={color} />
      <TouchableOpacity style={s.who} onPress={onOpen} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${label}: ${name}. See full details`}>
        <PersonPhoto name={name} photo={photo} color={color} size={72} />
        <View style={s.text}>
          <Text style={s.label}>{label}</Text>
          <Text style={s.name} numberOfLines={2}>{name}</Text>
          <Text style={s.role} numberOfLines={1}>{role}</Text>
          <ClinicianStatusBadge status={status} />
        </View>
        <View style={s.go}><Ionicons name="chevron-forward" size={18} color={color} /></View>
      </TouchableOpacity>
      <View style={s.acts}>
        {actions.map((a) => (
          <TouchableOpacity key={a.label} style={s.act} onPress={a.onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={a.a11y || a.label}>
            <MaterialCommunityIcons name={a.icon} size={25} color={a.color || color} />
            <Text style={s.actText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export const glassCard = { borderRadius: 24, padding: 15, borderWidth: 1.5, borderColor: '#ffffff', backgroundColor: 'rgba(255,255,255,0.6)', boxShadow: '0px 6px 20px rgba(19,50,90,0.11)' };

const s = StyleSheet.create({
  card: glassCard,
  who: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  photo: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', boxShadow: '0px 3px 10px rgba(19,50,90,0.18)' },
  letters: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  label: { fontSize: 12.5, fontWeight: '600', color: '#55647a' },
  name: { fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3, color: INK, marginTop: 1 },
  role: { fontSize: 13.5, color: '#44536a', marginTop: 2 },
  go: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: '#e6ecf4' },
  acts: { flexDirection: 'row', gap: 8, marginTop: 14 },
  act: { flex: 1, minHeight: 62, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#e3eaf3' },
  actText: { fontSize: 13, fontWeight: '600', color: INK },
});
