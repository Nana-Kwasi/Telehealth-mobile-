import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MedicalColors } from '../constants/colors';

/**
 * The pieces the medical patient and doctor homes share. Same arrangement as the
 * therapy client's home, in the medical blue.
 */
const INK = MedicalColors.text;

/** White card with a soft lift. */
export const homeCard = {
  borderRadius: 22, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#ffffff', boxShadow: '0px 4px 14px rgba(19,60,100,0.10)',
};

/** Greeting on the left, the picture melting into the blue on the right. */
export function HomeHero({ color, clear, source, artWidth, children, style }) {
  return (
    <View style={[s.hero, { backgroundColor: color }, style]}>
      <View style={[s.heroArt, { width: artWidth }]} pointerEvents="none">
        <Image source={source} style={s.heroImage} resizeMode="cover" accessible={false} />
        <LinearGradient colors={[color, clear]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.heroFade} />
      </View>
      <View style={s.heroText}>{children}</View>
    </View>
  );
}

export function HeroDate() {
  return (
    <View style={s.heroDateRow}>
      <MaterialCommunityIcons name="calendar-month" size={18} color="#ffffff" />
      <Text style={s.heroDate} maxFontSizeMultiplier={1.15}>
        {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
      </Text>
    </View>
  );
}

/** Numbers, three to a row. Each opens the page it counts. */
export function StatCards({ items, style }) {
  return (
    <View style={[s.stats, style]}>
      {items.map((x) => (
        <TouchableOpacity key={x.label} style={[homeCard, s.stat]} onPress={x.go} activeOpacity={0.85}
          accessibilityRole="button" accessibilityLabel={`${x.label}: ${x.value}`}>
          <LinearGradient colors={[`${x.color}00`, `${x.color}14`]} style={[StyleSheet.absoluteFill, s.wash]} pointerEvents="none" />
          <MaterialCommunityIcons name={x.icon} size={32} color={x.color} />
          <Text style={[s.statNumber, x.tinted && { color: x.color }, String(x.value).length > 4 && s.statLong]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{x.value}</Text>
          <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15}>{x.label}</Text>
          <View style={s.statGo}><Ionicons name="chevron-forward" size={13} color={MedicalColors.primary} /></View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function HomeHeading({ title, action, onAction, style }) {
  return (
    <View style={[s.headingRow, style]}>
      <Text style={s.heading} accessibilityRole="header">{title}</Text>
      {onAction ? (
        <TouchableOpacity style={s.seeAll} onPress={onAction} accessibilityRole="button" accessibilityLabel={`${action}: ${title}`} hitSlop={8}>
          <Text style={s.seeAllText}>{action}</Text>
          <Ionicons name="chevron-forward" size={16} color={MedicalColors.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** One line of shortcuts that slides sideways, edge to edge. `inset` is the page's own side padding. */
export function QuickRow({ items, inset = 0 }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -inset, flexGrow: 0 }} contentContainerStyle={s.quickRow}>
      {items.map((x) => (
        <TouchableOpacity key={x.label} style={[homeCard, s.quick]} onPress={x.onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={x.label}>
          <MaterialCommunityIcons name={x.icon} size={26} color={x.color} />
          <Text style={s.quickText} numberOfLines={x.label.includes(' ') ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1}>{x.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

/** A card with an icon, a title and a small picture; tapping it opens or closes what is inside. */
export function HomePanel({ icon, color, title, sub, art, open, onToggle, children, style }) {
  return (
    <View style={[homeCard, s.panelCard, style]}>
      <TouchableOpacity style={s.rowHead} onPress={onToggle} activeOpacity={0.8}
        accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title}>
        <View style={s.rowBlob} pointerEvents="none" />
        <MaterialCommunityIcons name={icon} size={32} color={color} />
        <View style={s.rowText}>
          <Text style={s.rowTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{title}</Text>
          <Text style={s.rowSub}>{sub}</Text>
        </View>
        {art}
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={20} color={MedicalColors.primary} />
      </TouchableOpacity>
      {open ? <View style={s.panel}>{children}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { minHeight: 160, borderRadius: 24, overflow: 'hidden', justifyContent: 'center', boxShadow: '0px 5px 16px rgba(19,60,100,0.16)' },
  heroArt: { position: 'absolute', right: 0, top: 0, bottom: 0 },
  heroImage: { width: '100%', height: '100%' },
  heroFade: { position: 'absolute', left: -1, top: 0, bottom: 0, width: 56 },
  heroText: { width: '62%', paddingLeft: 16, paddingVertical: 16 },
  heroDateRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5 },
  heroDate: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  stat: { flexGrow: 1, flexBasis: '30%', alignItems: 'center', paddingTop: 10, paddingBottom: 11, paddingHorizontal: 6 },
  wash: { borderRadius: 20 },
  statNumber: { fontSize: 21, fontWeight: '800', color: INK, marginTop: 2, maxWidth: '78%' },
  statLong: { fontSize: 16, lineHeight: 25, maxWidth: '64%' }, // clear of the arrow
  statLabel: { fontSize: 12.5, fontWeight: '600', color: INK, maxWidth: '100%' },
  statGo: {
    position: 'absolute', right: 6, bottom: 32, width: 22, height: 22, borderRadius: 11, backgroundColor: '#ffffff',
    alignItems: 'center', justifyContent: 'center', boxShadow: '0px 1px 5px rgba(19,60,100,0.18)',
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginTop: 4, marginBottom: 9 },
  heading: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3, color: INK },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 4 },
  seeAllText: { fontSize: 14, fontWeight: '700', color: MedicalColors.primary },
  quickRow: { gap: 9, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 18 },
  // Just over four to a screen, so the cut-off card shows there is more.
  quick: { width: 80, minHeight: 72, borderRadius: 18, alignItems: 'center', gap: 4, paddingTop: 9, paddingBottom: 7, paddingHorizontal: 3 },
  quickText: { fontSize: 11.5, lineHeight: 14, fontWeight: '600', textAlign: 'center', color: INK },
  panelCard: { overflow: 'hidden' },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 70, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6 },
  rowBlob: { position: 'absolute', right: -10, top: 8, width: 190, height: 130, borderTopLeftRadius: 100, backgroundColor: 'rgba(30,107,184,0.08)' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: INK },
  rowSub: { fontSize: 11.5, lineHeight: 15, color: '#475569', marginTop: 2 },
  panel: { paddingHorizontal: 12, paddingBottom: 14, paddingTop: 8 },
});
