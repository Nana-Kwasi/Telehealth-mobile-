import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { loadPharmacyDirectory, matchPharmacies } from '../utils/pharmacyMatch';

/** Under a typed pharmacy: says whether it is already on NessaHub, and links it in one tap. */
export default function PharmacyMatch({ name, phone, onUse }) {
  const [dir, setDir] = useState(null);
  const [failed, setFailed] = useState(false);
  const typed = name.trim().length >= 3 || phone.replace(/\D/g, '').length >= 9;

  useEffect(() => {
    if (!typed) return undefined;
    let live = true;
    loadPharmacyDirectory().then((d) => { if (live) { setDir(d); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [typed]);

  const matches = useMemo(() => (dir ? matchPharmacies(dir, { name, phone }) : []), [dir, name, phone]);
  if (!typed || (!dir && !failed)) return null;

  if (!matches.length) {
    return (
      <Text style={S.none}>
        {failed ? 'Could not check whether this pharmacy is on NessaHub.' : 'No match on NessaHub.'}
        {' '}It will be saved as a contact only, and prescriptions cannot be sent to it.
      </Text>
    );
  }
  return (
    <View style={S.box}>
      <Text style={S.title}>Is it one of these? They are on NessaHub and can receive prescriptions.</Text>
      {matches.map((m) => {
        const sub = [m.br.address || m.br.city, m.samePhone && 'Same phone number'].filter(Boolean).join(' · ');
        return (
          <View key={m.br.id} style={S.row}>
            <View style={{ flex: 1 }}>
              <Text style={S.name}>{[m.ph.pharmacyName || m.ph.name, m.br.branchName].filter(Boolean).join(', ')}</Text>
              {sub ? <Text style={S.sub}>{sub}</Text> : null}
            </View>
            <TouchableOpacity style={S.use} onPress={() => onUse(m)} accessibilityRole="button">
              <Text style={S.useText}>Use this one</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

const S = StyleSheet.create({
  none: { marginTop: 8, fontSize: 13, lineHeight: 19, color: '#64748b' },
  box: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe' },
  title: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#14427e', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#dbeafe' },
  name: { fontSize: 14.5, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 12.5, color: '#64748b', marginTop: 2 },
  use: { backgroundColor: '#1e6bb8', borderRadius: 999, paddingVertical: 9, paddingHorizontal: 13 },
  useText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
