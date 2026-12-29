import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/** The mint ground of the first screen: soft light, two large curves at the top and waves at the foot. */
export function HomeWaves({ width, height }) {
  const w = width;
  const h = height;
  const foot = h - Math.min(h * 0.135, 120);
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} accessible={false} pointerEvents="none">
      <Defs>
        <LinearGradient id="hwBase" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#ffffff" /><Stop offset="0.35" stopColor="#e4f7ec" /><Stop offset="0.65" stopColor="#bfebcf" /><Stop offset="1" stopColor="#dff6e8" />
        </LinearGradient>
        <LinearGradient id="hwTop" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#c5efd3" /><Stop offset="1" stopColor="#5fcb89" />
        </LinearGradient>
        <LinearGradient id="hwSide" x1="1" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2eb566" /><Stop offset="1" stopColor="#9fe2b8" />
        </LinearGradient>
        <LinearGradient id="hwBand" x1="0" y1="0" x2="1" y2="0.6">
          <Stop offset="0" stopColor="#93deb0" stopOpacity="0.75" /><Stop offset="1" stopColor="#c9f0d7" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id="hwGlow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#ffffff" stopOpacity="0.9" /><Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id="hwW1" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#a9e6bf" /><Stop offset="0.5" stopColor="#c9f0d7" /><Stop offset="1" stopColor="#6fd296" />
        </LinearGradient>
        <LinearGradient id="hwW2" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#4cc47c" /><Stop offset="0.55" stopColor="#8fdcab" /><Stop offset="1" stopColor="#38b66c" />
        </LinearGradient>
        <LinearGradient id="hwW3" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#0f9a50" /><Stop offset="1" stopColor="#5ecb88" />
        </LinearGradient>
      </Defs>
      <Rect width={w} height={h} fill="url(#hwBase)" />
      <Circle cx={w * 1.02} cy={h * 0.06} r={w * 0.52} fill="url(#hwTop)" opacity="0.85" />
      <Circle cx={w * 1.2} cy={h * 0.215} r={w * 0.36} fill="url(#hwSide)" opacity="0.8" />
      <Path d={`M0 ${h * 0.385} C${w * 0.3} ${h * 0.36} ${w * 0.55} ${h * 0.41} ${w} ${h * 0.36} V${h * 0.62} H0 Z`} fill="url(#hwBand)" />
      <Ellipse cx={w * 0.12} cy={h * 0.2} rx={w * 0.55} ry={h * 0.2} fill="url(#hwGlow)" />
      <Ellipse cx={w * 0.45} cy={h * 0.86} rx={w * 0.6} ry={h * 0.13} fill="url(#hwGlow)" />
      <Path d={`M0 ${foot + 12} C${w * 0.25} ${foot + 52} ${w * 0.42} ${foot + 74} ${w * 0.62} ${foot + 40} S${w * 0.9} ${foot - 6} ${w} ${foot - 8} V${h} H0 Z`} fill="url(#hwW1)" />
      <Path d={`M0 ${foot + 48} C${w * 0.28} ${foot + 34} ${w * 0.42} ${foot + 88} ${w * 0.66} ${foot + 74} S${w * 0.9} ${foot + 28} ${w} ${foot + 20} V${h} H0 Z`} fill="url(#hwW2)" />
      <Path d={`M0 ${foot + 78} C${w * 0.2} ${foot + 44} ${w * 0.4} ${foot + 72} ${w * 0.62} ${foot + 100} S${w * 0.9} ${foot + 118} ${w} ${foot + 100} V${h} H0 Z`} fill="url(#hwW3)" />
    </Svg>
  );
}

const TINT = '#4f9a6c';

/** The faint picture in the corner of each service card. */
export function CardArt({ kind, size = 84 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false} pointerEvents="none">
      {kind === 'mind' ? (
        <G opacity="0.36">
          <Path fill={TINT} fillRule="evenodd" d="M20 100 C22 88 30 84 30 78 L18 78 C13 78 12 74 13 69 L13 62 L7 59 C5 58 5 56 6 54 L14 42 C14 16 32 4 54 4 C78 4 92 20 92 42 C92 60 80 66 80 80 C80 90 88 94 92 100 Z M53 62 C36 50 33 42 37 35 C41 29 49 30 53 37 C57 30 65 29 69 35 C73 42 70 50 53 62 Z" />
        </G>
      ) : null}
      {kind === 'doctor' ? (
        <G opacity="0.36">
          <Path fill={TINT} d="M50 2 C62 2 68 10 67 22 C66 34 59 42 50 42 C41 42 34 34 33 22 C32 10 38 2 50 2 Z M41 38 H59 V50 L50 58 L41 50 Z" />
          <Path fill={TINT} opacity="0.6" d="M41 46 L50 58 L59 46 L80 54 C92 58 94 74 96 100 H4 C6 74 8 58 20 54 Z" />
          <Path fill={TINT} d="M46 59 H54 L56 82 L50 92 L44 82 Z" />
          <Path fill="none" stroke={TINT} strokeWidth="3.4" strokeLinecap="round" d="M33 51 C30 62 28 68 28 76 M67 51 C70 60 72 64 72 70 M64 86 V78 C64 68 80 68 80 78 V86" />
          <Circle cx="28" cy="81" r="5" fill="none" stroke={TINT} strokeWidth="3.2" />
        </G>
      ) : null}
      {kind === 'talk' ? (
        <G opacity="0.4" fill={TINT}>
          <Circle cx="24" cy="25" r="10" /><Circle cx="76" cy="20" r="10" />
          <Path d="M14 38 C22 34 31 38 33 46 L36 56 L47 53 L48 58 L35 63 L31 62 V70 H42 C46 70 47 73 47 76 V97 H40 V79 H18 C12 79 10 74 10 68 Z" />
          <Path d="M86 33 C78 29 69 33 67 41 L64 52 L53 50 L52 55 L65 59 L69 58 V70 H58 C54 70 53 73 53 76 V97 H60 V79 H82 C88 79 90 74 90 68 Z" />
          <Path opacity="0.6" d="M3 58 H8 V82 H28 V98 H24 V87 H8 V98 H3 Z M97 58 H92 V82 H72 V98 H76 V87 H92 V98 H97 Z" />
        </G>
      ) : null}
      {kind === 'review' ? (
        <G>
          <Path opacity="0.16" fill={TINT} fillRule="evenodd" d="M18 4 H78 Q88 4 88 14 V84 Q88 94 78 94 H18 Q8 94 8 84 V14 Q8 4 18 4 Z M24 22 V30 H72 V22 Z M24 40 V48 H72 V40 Z M24 58 V66 H48 V58 Z" />
          <Path fill="#3fae6d" d="M74 48 L96 56 V70 C96 84 87 92 74 97 C61 92 52 84 52 70 V56 Z" />
          <Path d="M64 72 L72 80 L85 65" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      ) : null}
    </Svg>
  );
}

/** Two people with a speech bubble between them. */
export function TalkIcon({ size = 28, color = '#fff' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      <Path d="M18 4 H31 Q38 4 38 11 T31 18 H27 L24 23 L21 18 H18 Q11 18 11 11 T18 4 Z M19 11 H19.1 M24.5 11 H24.6 M30 11 H30.1" />
      <Circle cx="10" cy="28" r="4.5" /><Circle cx="38" cy="28" r="4.5" />
      <Path d="M2 44 V42 Q2 36 10 36 T18 42 V44 Z M30 44 V42 Q30 36 38 36 T46 42 V44 Z" />
    </Svg>
  );
}

/** The faint figure at the foot of each therapy card. */
export function TherapyArt({ kind, width = 110 }) {
  return (
    <Svg width={width} height={width * 0.72} viewBox="0 0 110 79" accessible={false} pointerEvents="none">
      <G fill={TINT} opacity="0.17">
        <Path d="M14 79 C14 66 13 58 11 50 C18 55 19 66 18 79 Z" />
        <Path d="M12 58 C2 56 -2 48 -3 40 C7 42 13 49 12 58 Z M16 62 C17 51 24 45 33 43 C33 53 27 61 16 62 Z M14 72 C6 73 0 69 -4 63 C5 61 12 65 14 72 Z M18 74 C21 66 29 63 37 65 C34 73 27 77 18 74 Z" />
      </G>
      <G fill={TINT} opacity="0.36" transform="translate(33 25) scale(0.7)">
        {kind === 'individual' ? (
          <>
            <Circle cx="84" cy="13" r="7" /><Circle cx="84" cy="4.5" r="3" />
            <Path d="M80 19 H88 V24 C96 25 98 31 99 38 L104 58 C109 60 112 65 110 70 C107 76 99 75 92 76 H76 C69 75 61 76 58 70 C56 65 59 60 64 58 L69 38 C70 31 72 25 80 24 Z" />
          </>
        ) : null}
        {kind === 'couples' ? (
          <>
            <Circle cx="70" cy="22" r="8" /><Circle cx="91" cy="20" r="8.5" /><Path d="M62 20 C60 28 60 34 63 37 L68 30 Z" />
            <Path d="M66 32 H75 C80 34 81 38 81 42 C82 35 85 31 89 30 H95 C104 33 106 42 106 52 V79 H56 V54 C56 42 58 34 66 32 Z" />
          </>
        ) : null}
        {kind === 'teen' ? (
          <>
            <Path d="M85 8 C98 8 104 17 103 27 C102 37 96 42 88 42 C80 42 74 40 73 33 L69 30 L72 24 C72 14 76 8 85 8 Z" /><Circle cx="100" cy="8" r="5.5" />
            <Path d="M81 44 H93 C104 47 107 57 107 79 H66 C66 60 70 47 81 44 Z" />
          </>
        ) : null}
      </G>
    </Svg>
  );
}
