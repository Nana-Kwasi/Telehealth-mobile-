import React from 'react';
import { ScrollView } from 'react-native';
import { InsuranceCardsMobile } from '../../components/InsuranceMobile';
import { GREEN } from '../../constants/therapyGreen';

/** A therapy client's insurance cards, as on the website's Insurance page. */
export default function ClientInsuranceScreen() {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#f5f5f5' }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
    >
      <InsuranceCardsMobile accent={GREEN} />
    </ScrollView>
  );
}
