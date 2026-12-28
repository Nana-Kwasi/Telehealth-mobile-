import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

/** What the support team answered, under the person's own request. */
export default function AdminReplies({ replies }) {
  const list = Array.isArray(replies) ? replies : [];
  if (!list.length) return <Text style={styles.none}>No reply yet.</Text>;
  return list.map((r, i) => {
    const at = r?.sentAt?.seconds ? new Date(r.sentAt.seconds * 1000) : r?.sentAt ? new Date(r.sentAt) : null;
    return (
      <View key={i} style={styles.box}>
        <Text style={styles.from}>NessaHub support{at && !Number.isNaN(at.getTime()) ? ` · ${at.toLocaleString()}` : ''}</Text>
        <Text style={styles.text}>{typeof r === 'string' ? r : (r?.text || r?.message || '')}</Text>
      </View>
    );
  });
}

const styles = StyleSheet.create({
  none: { fontSize: 13, color: '#94a3b8', marginTop: 8 },
  box: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: '#f0f9ff', borderWidth: 1, borderColor: '#bae6fd' },
  from: { fontSize: 12, fontWeight: '700', color: '#0369a1' },
  text: { fontSize: 14, color: '#0c4a6e', marginTop: 2 },
});
