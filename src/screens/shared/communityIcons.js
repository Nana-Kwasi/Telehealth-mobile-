// Shared by the member and moderator community screens.
export const GROUP_ICON = {
  diabetes: ['Diabetes', 'sky'], 'blood-pressure-heart': ['BloodPressure', 'rose'], 'sickle-cell': ['BloodCells', 'rose'],
  'asthma-breathing': ['Lungs', 'teal'], 'pregnancy-new-parents': ['Pregnant', 'pink'], 'weight-fitness': ['Running', 'orange'],
  'skin-beauty': ['SkinLayers', 'amber'], 'healthy-ageing': ['Elderly', 'emerald'], sleep: ['HappySleepy', 'indigo'],
  'low-mood': ['MentalHealth', 'violet'], 'anxiety-stress': ['FaceNervous', 'blue'], 'grief-loss': ['People', 'slate'],
};

export const groupIcon = (g) => GROUP_ICON[g.slug] || [g.category === 'mind' ? 'Psychology' : g.category === 'lifestyle' ? 'Exercise' : 'Health', 'indigo'];
export const CATEGORY = { medical: 'Health conditions', lifestyle: 'Fitness, beauty and longevity', mind: 'Mind and feelings' };
export const AUDIENCE = { all: 'Patients and clients', medical: 'Medical patients', therapy: 'Therapy clients' };
