/**
 * Words and groups for the "your doctor" / "your therapist" screen.
 * Shared by web and mobile: keep the two copies in step
 * (Telehealth/src/utils/clinicianDetail.js).
 */
import { fromProfile } from '../constants/clinicianProfile';

const has = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(v).trim() !== '');
const tidy = (x) => { const t = String(x).replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** A therapist's job in words, whichever field their profile keeps it in. */
export const therapistRole = (t) => tidy([t?.professionalType, t?.type, t?.title, t?.specialization, t?.specialty].find((v) => typeof v === 'string' && v.trim()) || 'Therapist');
const OFF = ['cancelled', 'canceled', 'rejected', 'declined'];

export const dayText = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
export const timeText = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const titled = (kind, name) => (kind === 'doctor' && name && !/^(dr|prof)\b/i.test(name) ? `Dr. ${name}` : name || (kind === 'doctor' ? 'Your doctor' : 'Your therapist'));

export function clinicianDetail(kind, profile = {}, care = {}) {
  const doctor = kind === 'doctor';
  const { values: v } = fromProfile(kind, profile);
  const name = titled(kind, v.fullName);
  const years = Number(v.experience || v.yearsExperience) || 0;
  const languages = v.languages || v.languagesSpoken || [];
  const specialties = [...(Array.isArray(profile.specialties) ? profile.specialties : []), ...(v.focusAreas || [])].map(tidy)
    .filter((x, i, all) => x && all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
  const ways = doctor
    ? [v.consultationTypes?.video && 'Video or audio', v.consultationTypes?.chat && 'Chat', v.consultationTypes?.inPerson && 'In person'].filter(Boolean)
    : [v.consultationMode && tidy(v.consultationMode)].filter(Boolean);
  const place = [profile.area, v.city, v.region].filter(has).filter((x, i, all) => all.indexOf(x) === i).join(', ');
  const address = v.practiceAddress || (typeof profile.location === 'string' ? profile.location : '');

  const visits = care.visits || [];
  const upcoming = visits.filter((x) => x.ahead && !OFF.includes(x.status) && x.status !== 'completed').reverse();
  const past = visits.filter((x) => !upcoming.includes(x));
  const done = visits.filter((x) => x.status === 'completed');
  const kept = visits.filter((x) => !x.ahead && !OFF.includes(x.status));

  const facts = (rows) => rows.filter(([, val]) => has(val)).map(([label, val]) => [label, Array.isArray(val) ? val.map(tidy).join(', ') : String(val)]);
  return {
    name,
    role: doctor ? v.specialization || 'Medical doctor' : (v.professionalType && tidy(v.professionalType)) || profile.specialization || 'Therapist',
    photo: profile.photoURL || profile.profileImageUrl || profile.avatarUrl || profile.profileImage || null,
    status: profile.availabilityStatus,
    bio: v.bio,
    specialties,
    approaches: v.therapyApproaches || [],
    languages,
    years,
    lookingAfter: care.lookingAfter ?? null,
    done: done.length,
    since: kept.length ? kept[kept.length - 1].at : null,
    upcoming,
    past,
    background: facts([['Education', v.education], ['Qualifications', v.qualifications], ['Work experience', v.workExperience]]),
    licence: facts([['Licence number', v.licenseNumber], ['Licensed by', v.licensingAuthority], ['Experience', years ? plural(years, 'year') : ''], ['On NessaHub since', care.joinedAt ? new Date(care.joinedAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '']]),
    practice: facts([
      ['Languages', languages], ['Ways to meet', ways], ['Sees', v.careFormats], ['Age groups', v.ageGroupsServed],
      ['Session length', v.sessionDuration ? `${v.sessionDuration} minutes` : ''],
      [doctor ? 'Consultation fee' : 'Session fee', Number(v.consultationFee) > 0 ? `GHS ${v.consultationFee}` : ''],
      ['Practice', v.practiceName], ['Address', address], ['City', place],
    ]),
    contact: { phone: v.phone, email: profile.email },
    hours: typeof v.availability === 'string' ? v.availability : '',
    freeDays: groupByDay(care.freeTimes || []),
    away: (care.away || []).map((a) => (dayText(a.startsAt) === dayText(a.endsAt) ? dayText(a.startsAt) : `${dayText(a.startsAt)} to ${dayText(a.endsAt)}`)),
    reviews: { average: null, count: 0, rows: [], canReview: false, ...(care.reviews || {}) },
  };
}

function groupByDay(slots) {
  const days = [];
  slots.forEach((s) => {
    const day = dayText(s.startsAt);
    let row = days.find((d) => d.day === day);
    if (!row) { row = { day, times: [] }; days.push(row); }
    row.times.push(`${timeText(s.startsAt)} to ${timeText(s.endsAt)}`);
  });
  return days;
}

/** "Completed", "Missed", "Confirmed": a past visit nobody closed is not still "confirmed". */
export function visitState(v) {
  if (OFF.includes(v.status)) return ['Cancelled', 'rose'];
  if (v.status === 'completed') return ['Completed', 'green'];
  if (['missed', 'no_show', 'no-show'].includes(v.status)) return ['Missed', 'rose'];
  if (v.ahead) return v.status === 'pending' ? ['Waiting for reply', 'amber'] : ['Booked', 'blue'];
  return ['Not marked done', 'slate'];
}
export const channelText = (v, doctor) => (v.channel === 'visit' ? 'Appointment' : `${tidy(v.channel)} ${doctor ? 'visit' : 'session'}`);
