import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { fetchBooking } from '../../../services/homeCareService';
import { HomeCareColors as C } from '../../../constants/homeCareColors';
import { hc } from '../../../components/home-care/homeCareStyles';

export default function HomeCareVisitSummaryScreen({ route }) {
  const { bookingId } = route.params;
  const [booking, setBooking] = useState(null);

  useEffect(() => {
    fetchBooking(bookingId).then(setBooking);
  }, [bookingId]);

  if (!booking) {
    return (
      <View style={[hc.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }

  const s = booking.patientVisitSummary || {};
  const vitals = Object.entries(s.vitals || {}).filter(([, v]) => v !== '' && v != null);

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={hc.screen} contentContainerStyle={hc.content}>
      <Text style={hc.title}>Visit summary</Text>
      <View style={hc.card}>
        <Text style={hc.label}>Care provided</Text>
        <Text style={{ color: C.textSecondary, lineHeight: 20 }}>{s.careSummary || '—'}</Text>
        {vitals.length ? (
          <>
            <Text style={[hc.label, { marginTop: 12 }]}>Vitals</Text>
            {vitals.map(([name, value]) => (
              <Text key={name} style={{ color: C.textSecondary }}>
                {name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}: {String(value)}
              </Text>
            ))}
          </>
        ) : null}
        {s.incidentsFlagged ? (
          <Text style={{ color: C.error, marginTop: 8 }}>An incident was flagged during this visit.</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}
