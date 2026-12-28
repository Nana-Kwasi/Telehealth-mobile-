/**
 * The times of day shown beside a medicine.
 *
 * What the prescriber wrote wins: "once a day, nocte" is Night, never the
 * usual Morning. When the wording cannot be read safely the times are left
 * out, so the written instruction is the only thing the patient sees.
 */
const USUAL = {
  'Once per Day': ['Morning'],
  'BID (2x/day)': ['Morning', 'Evening'],
  'TID (3x/day)': ['Morning', 'Afternoon', 'Night'],
  'Q4H (every 4h)': ['6:00', '10:00', '14:00', '18:00', '22:00', '02:00'],
  'Q6H (every 6h)': ['6:00', '12:00', '18:00', '00:00'],
  'Q8H (every 8h)': ['8:00', '16:00', '00:00'],
  'Q12H (every 12h)': ['8:00', '20:00'],
};

const TIMES = [
  ['Morning', /\b(mane|qam|mornings?|breakfast)\b/],
  ['Afternoon', /\b(afternoons?|midday|noon|lunch(time)?)\b/],
  ['Evening', /\b(evenings?|supper|dinner)\b/],
  ['Night', /\b(nocte|noct|qhs|hs|nightly|bed ?time|before bed|nights?(?! sweats?))\b/],
];

const COUNT = { 'Once per Day': 1, 'Q24H (every 24h)': 1, 'BID (2x/day)': 2, 'TID (3x/day)': 3 };

/** `general` is the prescription's overall instruction; pass it only when there is one medicine. */
export function doseTimes(med, general = '') {
  const usual = USUAL[med?.frequency] || [];
  const count = COUNT[med?.frequency];
  if (!count) return usual;
  const inText = (words) => TIMES.filter(([, re]) => re.test(words)).map(([label]) => label);
  let text = [med.dosage, med.specialInstructions].filter(Boolean).join(' ').toLowerCase();
  if (!inText(text).length) text = String(general || '').toLowerCase();
  const named = inText(text);
  if (!named.length) return usual;
  if (named.length !== count || /\b(not|never|avoid|except|or)\b/.test(text)) return [];
  return named;
}

/** The medicines with their times worked out again, after the overall instruction changed. */
export function retime(medications, general) {
  return medications.length === 1 ? [{ ...medications[0], schedule: doseTimes(medications[0], general) }] : medications;
}

/** Fields that decide the times; changing one works them out again. */
export const DOSE_TIME_FIELDS = ['frequency', 'dosage', 'specialInstructions'];

/** The times and any extra instruction, for the one-line summary of a medicine. */
export function doseWhen(med) {
  const times = Array.isArray(med?.schedule) ? med.schedule.join(', ') : '';
  return [times, med?.specialInstructions].filter(Boolean).join(' · ');
}

const PLAIN = {
  'BID (2x/day)': 'Twice a day', 'TID (3x/day)': '3 times a day', 'Once per Day': 'Once a day',
};

/** Prescriber's shorthand in words a patient knows: "Q8H (every 8h)" is "Every 8 hours". */
export function plainFrequency(frequency) {
  const every = /^Q\d+H \(every (\d+)h\)$/.exec(frequency || '');
  return every ? `Every ${every[1]} hours` : PLAIN[frequency] || frequency || '';
}

/** When to take it, for the patient: the times if known, otherwise what the prescriber wrote. */
export function plainWhen(med) {
  const times = Array.isArray(med?.schedule) ? med.schedule.join(', ') : '';
  const note = (med?.specialInstructions || '').trim();
  const shorthand = /^(nocte|noct|qhs|hs|mane|qam)$/i.test(note);
  if (shorthand) return times || (/^(mane|qam)$/i.test(note) ? 'In the morning' : 'At night');
  return [times, note].filter(Boolean).join(' · ');
}
