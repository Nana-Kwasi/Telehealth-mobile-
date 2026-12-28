import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';

/** Heart, pulse and leaf mark with the NessaHub name, sized by total width. */
export default function NessaHubHeartLogo({ width = 200, tagline = true }) {
  const mark = width * 0.33;
  return (
    <View style={[styles.row, { width }]} accessible accessibilityRole="image" accessibilityLabel="NessaHub. Better Health. Brighter Tomorrow.">
      <Svg width={mark} height={mark * 0.9} viewBox="0 0 120 108">
        <Defs>
          <LinearGradient id="heart" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#23663a" />
            <Stop offset="1" stopColor="#4caf50" />
          </LinearGradient>
        </Defs>
        <Path
          d="M14 48 C2 18 40 -8 60 22 C80 -8 118 18 106 48 M20 62 C30 78 46 90 60 101 C67 95 74 90 80 84"
          fill="none" stroke="url(#heart)" strokeWidth="7" strokeLinecap="round"
        />
        <Path
          d="M2 55 H34 L42 40 L52 72 L62 34 L71 64 L77 55 H112"
          fill="none" stroke="#3f9a55" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"
        />
        <Path d="M84 96 C84 80 94 70 112 68 C113 86 102 97 84 96 Z" fill="#4caf50" />
        <Path d="M82 94 C70 94 66 86 66 78 C78 77 84 84 82 94 Z" fill="#7cc67f" />
        <Path d="M78 104 C86 94 94 84 106 74" fill="none" stroke="#23663a" strokeWidth="2.5" strokeLinecap="round" />
      </Svg>
      <View style={styles.words}>
        <Text style={[styles.name, { fontSize: width * (tagline ? 0.128 : 0.122) }]} numberOfLines={1} allowFontScaling={false}>
          Nessa<Text style={styles.hub}>Hub</Text>
        </Text>
        {tagline ? (
        <Text style={[styles.tag, { fontSize: width * 0.037 }]} numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}>
          Better Health. Brighter Tomorrow.
        </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginLeft: 16 },
  words: { flex: 1, marginLeft: 6 },
  name: { fontWeight: '800', letterSpacing: -0.5, color: '#1d4a2c' },
  hub: { color: '#3f9a45' },
  tag: { fontStyle: 'italic', fontWeight: '600', color: '#23663a' },
});
