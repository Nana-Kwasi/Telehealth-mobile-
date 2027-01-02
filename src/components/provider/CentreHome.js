import React from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

/**
 * The pieces of the pharmacy branch, lab and scan homes on the phone. Same
 * sections as the website's CentreKit, so staff find the same things in both.
 */
const INK = '#10233b';
const SOFT = '#55647a';
export const TONE = {
  blue: ['#e8f1fb', '#14508c'], green: ['#e6f6ec', '#12602f'], amber: ['#fdf2dc', '#8a4b09'], rose: ['#fdebec', '#9d1c2a'],
  violet: ['#f0ebfd', '#5630ab'], teal: ['#e3f4f6', '#0b5a70'], slate: ['#eef2f7', '#3c4c62'],
};

export function CentrePage({ name, line, color, tint, loading, refreshing, onRefresh, actions, children }) {
  const h = new Date().getHours();
  return (
    <ScrollView style={s.page} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color} />}>
      <View style={[s.head, { backgroundColor: tint }]}>
        <Text style={s.date}>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        <Text style={s.hello}>{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}{name ? `, ${name}` : ''}</Text>
        <Text style={s.line}>{line}</Text>
        <View style={s.headBtns}>{actions.map((a, i) => (
          <TouchableOpacity key={a.label} style={[s.headBtn, i ? s.headQuiet : { backgroundColor: color }]} onPress={a.go} activeOpacity={0.85} accessibilityRole="button">
            <MaterialCommunityIcons name={a.icon} size={18} color={i ? INK : '#fff'} /><Text style={[s.headBtnText, i > 0 && { color: INK }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{a.label}</Text>
          </TouchableOpacity>
        ))}</View>
      </View>
      {loading ? <ActivityIndicator color={color} style={{ margin: 28 }} /> : children}
    </ScrollView>
  );
}

export const Alert = ({ title, text, go }) => (
  <TouchableOpacity style={s.alert} onPress={go} activeOpacity={0.85} accessibilityRole="button">
    <MaterialCommunityIcons name="alert-outline" size={23} color="#9d1c2a" />
    <View style={{ flex: 1 }}><Text style={s.alertTitle}>{title}</Text><Text style={s.alertText}>{text}</Text></View>
    <MaterialCommunityIcons name="chevron-right" size={20} color="#9d1c2a" />
  </TouchableOpacity>
);

export function Numbers({ items }) {
  return (
    <View style={s.numbers}>{items.map((x) => {
      const T = x.go ? TouchableOpacity : View;
      return (
        <T key={x.label} style={s.number} onPress={x.go} activeOpacity={0.85}>
          <View style={[s.icon, { backgroundColor: TONE[x.tone][0] }]}><MaterialCommunityIcons name={x.icon} size={19} color={TONE[x.tone][1]} /></View>
          <Text style={s.numberValue} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
          <Text style={s.numberLabel} numberOfLines={1}>{x.label}</Text>
          {x.note ? <Text style={s.note} numberOfLines={1}>{x.note}</Text> : null}
        </T>
      );
    })}</View>
  );
}

export function Panel({ title, sub, more, color, children }) {
  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <View style={{ flex: 1 }}><Text style={s.panelTitle} accessibilityRole="header">{title}</Text>{sub ? <Text style={s.panelSub}>{sub}</Text> : null}</View>
        {more ? <TouchableOpacity onPress={more} hitSlop={10} accessibilityRole="button" accessibilityLabel={`View all: ${title}`}><Text style={[s.more, { color }]}>View all</Text></TouchableOpacity> : null}
      </View>
      {children}
    </View>
  );
}

export const Steps = ({ items }) => (
  <View style={s.steps}>{items.map((x) => (
    <TouchableOpacity key={x.label} style={[s.step, { backgroundColor: TONE[x.tone][0] }]} onPress={x.go} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${x.label}: ${x.value}`}>
      <Text style={[s.stepValue, { color: TONE[x.tone][1] }]}>{x.value}</Text><Text style={[s.stepLabel, { color: TONE[x.tone][1] }]} numberOfLines={1} adjustsFontSizeToFit>{x.label}</Text>
    </TouchableOpacity>
  ))}</View>
);

export const Shortcuts = ({ items }) => (
  <View style={s.shortcuts}>{items.map((x) => (
    <TouchableOpacity key={x.label} style={s.shortcut} onPress={x.go} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={x.badge ? `${x.label}, ${x.badge} waiting` : x.label}>
      <View style={[s.icon, { backgroundColor: TONE[x.tone][0] }]}><MaterialCommunityIcons name={x.icon} size={20} color={TONE[x.tone][1]} />
        {x.badge > 0 ? <View style={s.badge}><Text style={s.badgeText}>{x.badge > 99 ? '99+' : x.badge}</Text></View> : null}</View>
      <Text style={s.shortcutText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{x.label}</Text>
    </TouchableOpacity>
  ))}</View>
);

export function Line({ first, icon, tone = 'slate', title, sub, tag, tagTone = 'slate', go }) {
  const T = go ? TouchableOpacity : View;
  return (
    <T style={[s.row, first && s.first]} onPress={go} activeOpacity={0.75} accessibilityRole={go ? 'button' : undefined}>
      {icon ? <View style={[s.icon, { backgroundColor: TONE[tone][0] }]}><MaterialCommunityIcons name={icon} size={19} color={TONE[tone][1]} /></View> : null}
      <View style={{ flex: 1 }}><Text style={s.rowTitle} numberOfLines={1}>{title}</Text>{sub ? <Text style={s.rowSub} numberOfLines={2}>{sub}</Text> : null}</View>
      {tag ? <View style={[s.tag, { backgroundColor: TONE[tagTone][0] }]}><Text style={[s.tagText, { color: TONE[tagTone][1] }]}>{tag}</Text></View> : null}
    </T>
  );
}

export const Nothing = ({ icon, text, color }) => <View style={s.nothing}><MaterialCommunityIcons name={icon} size={28} color={color} /><Text style={s.nothingText}>{text}</Text></View>;

/** Two figures a day, side by side. */
export function DayBars({ days, a, b, color }) {
  const max = Math.max(1, ...days.flatMap((d) => [d.a, d.b]));
  const every = Math.ceil(days.length / 5);
  return (
    <View accessible accessibilityLabel={`${a}: ${days.reduce((n, d) => n + d.a, 0)}. ${b}: ${days.reduce((n, d) => n + d.b, 0)}.`}>
      <View style={s.chart}>{days.map((d) => (
        <View key={d.label} style={s.day}>
          <View style={[s.dayBar, { height: `${(d.a / max) * 100}%`, backgroundColor: color }]} /><View style={[s.dayBar, { height: `${(d.b / max) * 100}%`, backgroundColor: '#e0a02c' }]} />
        </View>
      ))}</View>
      <View style={s.dates}>{days.filter((_, i) => i % every === 0).map((d) => <Text key={d.label} style={s.note}>{d.label}</Text>)}</View>
      <View style={s.key}>{[[a, color], [b, '#e0a02c']].map(([t, c]) => <View key={t} style={s.keyItem}><View style={[s.dot, { backgroundColor: c }]} /><Text style={s.note}>{t}</Text></View>)}</View>
    </View>
  );
}

export function Ranked({ rows, color }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.map((r) => (
    <View key={r.name} style={{ marginBottom: 12 }}>
      <View style={s.rank}><Text style={s.rankName} numberOfLines={1}>{r.name}</Text><Text style={s.rowTitle}>{r.count}</Text></View>
      <View style={s.track}><View style={{ width: `${(r.count / max) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: color }} /></View>
    </View>
  ));
}

export const Facts = ({ rows }) => rows.map(([k, v, tone], i) => (
  <View key={k} style={[s.fact, i === 0 && s.first]}><Text style={s.factKey}>{k}</Text><Text style={[s.factValue, tone && { color: TONE[tone][1] }]}>{v}</Text></View>
));

const lift = { backgroundColor: '#ffffff', boxShadow: '0px 4px 14px rgba(19,50,90,0.07)' };
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f5f5' },
  content: { padding: 16, paddingBottom: 110, gap: 12 },
  head: { borderRadius: 24, padding: 19, borderWidth: 1, borderColor: '#ffffff' },
  date: { fontSize: 13.5, fontWeight: '600', color: SOFT },
  hello: { fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5, color: INK, marginTop: 5 },
  line: { fontSize: 14.5, lineHeight: 21, color: '#34475f', marginTop: 5 },
  headBtns: { flexDirection: 'row', gap: 9, marginTop: 15 },
  headBtn: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, borderRadius: 15 },
  headQuiet: { backgroundColor: 'rgba(255,255,255,0.9)' },
  headBtnText: { fontSize: 14, fontWeight: '700', color: '#ffffff', flexShrink: 1 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 19, backgroundColor: '#fdeeef', borderWidth: 1, borderColor: '#f6cdd1' },
  alertTitle: { fontSize: 14.5, fontWeight: '800', color: '#8c1b28' }, alertText: { fontSize: 13, lineHeight: 18, color: '#8c1b28', marginTop: 1 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  number: { ...lift, flexGrow: 1, flexBasis: '45%', borderRadius: 20, padding: 14 },
  numberValue: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, color: INK, marginTop: 9 },
  numberLabel: { fontSize: 13.5, fontWeight: '600', color: INK }, note: { fontSize: 12.5, color: SOFT, marginTop: 1 },
  panel: { ...lift, borderRadius: 22, padding: 17 },
  panelHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 13 },
  panelTitle: { fontSize: 16.5, fontWeight: '800', letterSpacing: -0.2, color: INK }, panelSub: { fontSize: 13, color: SOFT, marginTop: 2 },
  more: { fontSize: 14, fontWeight: '700' },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, borderRadius: 15, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center' },
  stepValue: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 }, stepLabel: { fontSize: 12.5, fontWeight: '700', marginTop: 1 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 15 },
  shortcut: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 }, shortcutText: { fontSize: 12.5, fontWeight: '600', color: INK },
  badge: { position: 'absolute', top: -5, right: -7, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#c5303f' }, badgeText: { fontSize: 11, fontWeight: '800', color: '#ffffff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#edf1f6' },
  first: { borderTopWidth: 0, paddingTop: 0 },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: INK }, rowSub: { fontSize: 13, lineHeight: 18, color: SOFT, marginTop: 1 },
  tag: { borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }, tagText: { fontSize: 12, fontWeight: '700' },
  nothing: { alignItems: 'center', gap: 8, paddingVertical: 10 }, nothingText: { maxWidth: 285, fontSize: 14, lineHeight: 20, textAlign: 'center', color: SOFT },
  chart: { height: 130, flexDirection: 'row', alignItems: 'flex-end', gap: 4, borderBottomWidth: 1, borderBottomColor: '#dfe6ef' },
  day: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 1 }, dayBar: { flex: 1, maxWidth: 9, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  dates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  key: { flexDirection: 'row', gap: 18, marginTop: 10 }, keyItem: { flexDirection: 'row', alignItems: 'center', gap: 6 }, dot: { width: 9, height: 9, borderRadius: 5 },
  rank: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 5 }, rankName: { flex: 1, fontSize: 14, fontWeight: '600', color: INK },
  track: { height: 7, borderRadius: 4, backgroundColor: '#edf1f6', overflow: 'hidden' },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#edf1f6' },
  factKey: { fontSize: 14, color: SOFT }, factValue: { fontSize: 14, fontWeight: '700', color: INK },
});
