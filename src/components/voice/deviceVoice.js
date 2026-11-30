import * as Speech from 'expo-speech';

/*
 * The phone's own voice, always a woman's, to match Nessa's natural voice
 * (af_heart on the server). Without this, iOS used the language's default
 * voice: en-GB is "Daniel", a man, so short phrases the server had not voiced
 * in time came out in a different, male voice.
 */
const IOS_FEMALE = ['Serena', 'Kate', 'Stephanie', 'Martha', 'Samantha', 'Ava', 'Allison', 'Susan', 'Zoe',
  'Karen', 'Moira', 'Tessa', 'Fiona', 'Victoria', 'Nicky', 'Catherine'];

let chosen; // undefined = not looked yet; null = none found

export async function femaleVoiceId() {
  if (chosen !== undefined) return chosen;
  try {
    const voices = (await Speech.getAvailableVoicesAsync()) || [];
    const en = voices.filter((v) => /^en[-_]/i.test(v.language || ''));
    const byName = (n) => en.filter((v) => (v.name || '').toLowerCase().includes(n.toLowerCase()));
    let pick = null;
    for (const n of IOS_FEMALE) {
      const hits = byName(n);
      if (hits.length) { pick = hits.find((v) => v.quality === 'Enhanced') || hits[0]; break; }
    }
    // Android names its voices by code; some say "female" outright.
    if (!pick) pick = en.find((v) => /female/i.test(`${v.name} ${v.identifier}`)) || null;
    chosen = pick ? pick.identifier : null;
  } catch {
    chosen = null;
  }
  return chosen;
}

// Look once, early, so the first fallback is already in the right voice.
femaleVoiceId();

/** Speak on the phone in the female voice. `options` as expo-speech. */
export function speakOnDevice(text, options = {}) {
  // The chosen voice always wins over any language passed in; without one, en-US (Samantha on iOS).
  Speech.speak(text, { ...options, ...(chosen ? { voice: chosen } : { language: 'en-US' }) });
}
