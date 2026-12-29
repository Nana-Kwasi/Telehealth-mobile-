import React from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polyline, Rect, Stop } from 'react-native-svg';

/** Small illustrations and mini charts for the therapy client's Home. */

const Leaves = ({ x, y, flip = 1, scale = 1 }) => (
  <G transform={`translate(${x} ${y}) scale(${flip * scale} ${scale})`}>
    <Path d="M0 0 C6 -8 12 -14 22 -20" stroke="#3f9a55" strokeWidth="1.6" fill="none" />
    <Path d="M5 -6 C3 -16 9 -22 16 -24 C18 -15 13 -8 5 -6 Z" fill="#5cb872" />
    <Path d="M11 -11 C18 -19 26 -20 33 -17 C28 -9 19 -7 11 -11 Z" fill="#3f9a55" />
    <Path d="M2 -2 C9 -7 17 -5 21 0 C14 5 6 4 2 -2 Z" fill="#7ccc8e" />
  </G>
);

export function CalendarArt({ width = 104, blue = false }) {
  const cells = [];
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 5; c += 1) cells.push([c, r]);
  return (
    <Svg width={width} height={width * 0.6} viewBox="0 0 120 72" accessible={false}>
      <Defs>
        <LinearGradient id="calTop" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={blue ? '#4f94d8' : '#57b56f'} /><Stop offset="1" stopColor={blue ? '#1e6bb8' : '#2f8a49'} />
        </LinearGradient>
        <LinearGradient id="calBody" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor="#dfe8f2" />
        </LinearGradient>
      </Defs>
      <Ellipse cx="60" cy="67" rx="38" ry="4" fill="#1d4a2c" opacity="0.12" />
      <Leaves x={27} y={66} flip={-1} scale={0.85} />
      <Leaves x={92} y={66} scale={0.85} />
      <Path d="M33 14 H89 Q93 14 93.6 18 L97 60 Q97 65 92 65 H30 Q25 65 25.4 60 L28.6 18 Q29 14 33 14 Z" fill="url(#calBody)" />
      <Path d="M33 12 H89 Q93 12 93.4 16 L94.2 25 H27.9 L28.6 16 Q29 12 33 12 Z" fill="url(#calTop)" />
      {[42, 54, 67, 80].map((x) => <Rect key={x} x={x} y="6" width="3.4" height="12" rx="1.7" fill="#5b6b7a" />)}
      {cells.map(([c, r]) => (
        <Rect key={`${c}-${r}`} x={34.5 + c * 11} y={31 + r * 10.5} width="7.4" height="6.6" rx="1.6"
          fill={c === 3 && r === 1 ? (blue ? '#1e6bb8' : '#2f8a49') : '#b8c8de'} />
      ))}
    </Svg>
  );
}

export function TrophyArt({ width = 92 }) {
  return (
    <Svg width={width} height={width * 0.72} viewBox="0 0 100 72" accessible={false}>
      <Defs>
        <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#f7b733" /><Stop offset="0.4" stopColor="#ffe08a" /><Stop offset="1" stopColor="#d98a12" />
        </LinearGradient>
      </Defs>
      <Leaves x={62} y={64} scale={1} />
      <Path d="M27 13 C12 11 13 33 32 35" stroke="#e0a024" strokeWidth="4.5" fill="none" strokeLinecap="round" />
      <Path d="M65 13 C80 11 79 33 60 35" stroke="#e0a024" strokeWidth="4.5" fill="none" strokeLinecap="round" />
      <Path d="M26 7 H66 C66 30 60 42 46 44 C32 42 26 30 26 7 Z" fill="url(#gold)" />
      <Ellipse cx="46" cy="7" rx="20" ry="3" fill="#ffeeb8" />
      <Path d="M42.5 43 H49.5 L51 54 H41 Z" fill="url(#gold)" />
      <Rect x="33" y="54" width="26" height="6" rx="2" fill="#c97f10" />
      <Rect x="30" y="59.5" width="32" height="9" rx="2.5" fill="#4a3426" />
    </Svg>
  );
}

/** Ring filled to `value` (0-1); the text goes inside as a sibling. */
export function Ring({ size = 64, stroke = 7, value = 0 }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <Svg width={size} height={size} accessible={false}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke="#d3e4dc" strokeWidth={stroke} fill="none" />
      {v > 0 ? (
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#3a9155" strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${len * v} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      ) : null}
    </Svg>
  );
}

export function MiniBars({ values, width = 92, height = 58 }) {
  const max = Math.max(1, ...values);
  const slot = width / values.length;
  const tones = ['#6fd39b', '#57bd85', '#3a9a63', '#2f7d50'];
  return (
    <Svg width={width} height={height} accessible={false}>
      {values.map((v, i) => {
        const h = v ? Math.max(8, (v / max) * height) : 3;
        const w = Math.min(18, slot * 0.62);
        return <Rect key={i} x={i * slot + (slot - w) / 2} y={height - h} width={w} height={h} rx={3} fill={tones[i % 4]} />;
      })}
    </Svg>
  );
}

/** Line of 1-10 scores, oldest first. */
export function MiniLine({ values, width = 96, height = 58 }) {
  const pad = 5;
  const pts = values.map((v, i) => [
    pad + (values.length > 1 ? (i * (width - pad * 2)) / (values.length - 1) : (width - pad * 2) / 2),
    height - pad - ((Math.max(1, Math.min(10, v)) - 1) / 9) * (height - pad * 2),
  ]);
  return (
    <Svg width={width} height={height} accessible={false}>
      <Polyline points={pts.map((p) => p.join(',')).join(' ')} stroke="#3a9155" strokeWidth="2" fill="none" />
      {pts.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r="3.2" fill="#2f7d43" />)}
    </Svg>
  );
}
