import React from 'react';
import { View, Text } from 'react-native';
import { FLAG_META, flagFor } from './diagnostics/diagUi';

/** The measured values of a lab result, with normal range and flag. Same as LabValues.js on the website. */
export function parseLabValues(json) {
  try { const v = JSON.parse(json || '[]'); return Array.isArray(v) ? v.filter((x) => x && x.name) : []; } catch { return []; }
}

export default function LabValuesMobile({ result, forPatient = false }) {
  const values = parseLabValues(result?.valuesJson);
  if (!values.length && !result?.critical) return null;
  return (
    <View style={{ marginBottom: 12 }}>
      {result.critical ? (
        <View accessibilityRole="alert" style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1.5, borderRadius: 10, padding: 11, marginBottom: 10 }}>
          <Text style={{ color: '#991b1b', fontWeight: '700', fontSize: 14 }}>{forPatient ? 'This result needs prompt attention. Please contact your doctor now.' : 'Critical result. This needs urgent attention.'}</Text>
        </View>
      ) : null}
      {values.length ? (
        <View style={{ backgroundColor: '#fff', borderColor: '#e2e8f0', borderWidth: 1.5, borderRadius: 12 }}>
          {values.map((v, i) => {
            const flag = FLAG_META[v.flag || (v.low != null || v.high != null ? flagFor({ kind: 'num', ...v }, v.value) : '')];
            const range = v.range || (v.low != null || v.high != null ? `${v.low ?? ''}–${v.high ?? ''} ${v.unit || ''}`.trim() : '');
            return (
              <View key={`${v.name}-${i}`} style={{ padding: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#eef2f6' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ flex: 1, fontSize: 15, color: '#0f172a' }}>{v.name}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: '#0f172a' }}>{v.value} {v.unit}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 3 }}>
                  <Text style={{ flex: 1, fontSize: 13, color: '#64748b' }}>{range ? `Normal: ${range}` : ''}</Text>
                  {flag ? <Text style={{ backgroundColor: flag.bg, color: flag.fg, borderRadius: 9, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontWeight: '700' }}>{flag.label}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
