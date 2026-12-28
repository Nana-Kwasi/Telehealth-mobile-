import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Modal, Platform, StyleSheet } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

/**
 * A date you pick from a calendar instead of typing. Value is 'YYYY-MM-DD'.
 * With `withTime` the value is 'YYYY-MM-DD HH:MM'. `optional` adds a clear button.
 * `timeOnly` picks a time, value 'HH:MM'.
 * iOS: a sheet with the calendar and Done. Android: the system date dialog.
 */
const two = (n) => String(n).padStart(2, '0');
const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s) => {
  const [, y, m, d, h, min] = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(s || '')) || [];
  const [, hh, mm] = /^(\d{1,2}):(\d{2})/.exec(String(s || '')) || [];   // a time on its own
  if (hh) { const t = new Date(); t.setHours(+hh, +mm, 0, 0); return t; }
  return y ? new Date(+y, m - 1, +d, +(h || 0), +(min || 0)) : new Date();
};

export default function DateField({ label, value, onChange, accent = '#0c4a6e', minimumDate, maximumDate, withTime = false, timeOnly = false, placeholder = timeOnly ? 'Choose time' : 'Choose date', optional = false, style }) {
  const out = (d) => (timeOnly ? `${two(d.getHours())}:${two(d.getMinutes())}` : withTime ? `${toIso(d)} ${two(d.getHours())}:${two(d.getMinutes())}` : toIso(d));
  const [step, setStep] = useState('date');   // Android asks for the time after the date
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(fromIso(value));
  const shown = value ? timeOnly
    ? fromIso(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : fromIso(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) }) : placeholder;

  const show = () => { setDraft(fromIso(value)); setStep(timeOnly ? 'time' : 'date'); setOpen(true); };

  return (
    <View style={style || { flex: 1 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TouchableOpacity style={s.field} onPress={show} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={value ? `${label || placeholder}: ${shown}` : label ? `${label}: ${shown}` : placeholder}>
        <Ionicons name={timeOnly ? 'time-outline' : 'calendar-outline'} size={17} color={accent} />
        <Text style={[s.value, !value && s.empty]} numberOfLines={1}>{shown}</Text>
        {optional && value ? (
          <TouchableOpacity onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear date">
            <Ionicons name="close-circle" size={17} color="#94a3b8" />
          </TouchableOpacity>
        ) : <Ionicons name="chevron-down" size={15} color="#94a3b8" />}
      </TouchableOpacity>

      {open && Platform.OS === 'android' ? (
        <DateTimePicker key={step} value={draft} mode={step} display={step === 'date' ? 'calendar' : 'default'} minimumDate={minimumDate} maximumDate={maximumDate}
          onChange={(e, d) => {
            if (e.type !== 'set' || !d) { setOpen(false); return; }
            if (withTime && step === 'date') { setDraft(d); setStep('time'); return; }
            setOpen(false); onChange(out(d));
          }} />
      ) : null}

      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <TouchableOpacity style={s.scrim} activeOpacity={1} onPress={() => setOpen(false)} />
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <TouchableOpacity onPress={() => setOpen(false)}><Text style={s.cancel}>Cancel</Text></TouchableOpacity>
              <Text style={s.sheetTitle}>{label || placeholder}</Text>
              <TouchableOpacity onPress={() => { onChange(out(draft)); setOpen(false); }}><Text style={[s.done, { color: accent }]}>Done</Text></TouchableOpacity>
            </View>
            {/* Pinned light: the picker follows the system theme and drew light text on this white sheet in dark mode. */}
            <DateTimePicker value={draft} mode={timeOnly ? 'time' : withTime ? 'datetime' : 'date'} display={timeOnly ? 'spinner' : 'inline'} themeVariant="light" accentColor={accent}
              minimumDate={minimumDate} maximumDate={maximumDate} onChange={(e, d) => d && setDraft(d)} />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6, marginTop: 10 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: '#fff' },
  value: { flex: 1, fontSize: 14, fontWeight: '600', color: '#0f172a' },
  empty: { color: '#64748b', fontWeight: '500' },
  scrim: { flex: 1, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 28, paddingHorizontal: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  sheetTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  cancel: { fontSize: 15, color: '#64748b', fontWeight: '600' },
  done: { fontSize: 15, fontWeight: '800' },
});
