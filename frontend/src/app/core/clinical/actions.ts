import { Disease, RISK_LABELS } from '../config';
import { Patient, Screening, Specialty, User, UserPreferences, VisitValues } from '../api/models';
import { ageAt } from './derived';
import { SCREENING_INPUTS, fieldLabel, FIELD_BY_KEY } from './fields';
import { formatValue } from './units';
import { DISEASE_LABEL } from '../ui/illustrations';

export const SPECIALTY_FOR: Record<Disease, Specialty> = {
  heart: 'cardiology', diabetes: 'endocrinology', kidney: 'nephrology', liver: 'hepatology', skin: 'dermatology',
};
export const SPECIALTY_LABEL: Record<Specialty, string> = {
  cardiology: 'Cardiology', endocrinology: 'Endocrinology', nephrology: 'Nephrology', hepatology: 'Hepatology', dermatology: 'Dermatology',
};
export const SPECIALTIES = Object.keys(SPECIALTY_LABEL) as Specialty[];

export const SUGGESTED_TEST: Record<Disease, { label: string; fields: string[] }> = {
  heart: { label: 'Exercise stress test, lipid panel and resting ECG', fields: ['max_heart_rate', 'exercise_angina', 'oldpeak', 'st_slope', 'cholesterol', 'resting_ecg'] },
  diabetes: { label: 'Oral glucose tolerance test with insulin', fields: ['ogtt_glucose', 'insulin'] },
  kidney: { label: 'Kidney panel: creatinine, urea, haemoglobin and urinalysis', fields: ['serum_creatinine', 'blood_urea', 'haemoglobin', 'urine_albumin', 'urine_sg'] },
  liver: { label: 'Liver function tests', fields: SCREENING_INPUTS.liver.required },
  skin: { label: 'Dermatology review with photographs of the lesions', fields: [] },
};

export const ACTION_LABEL: Record<NonNullable<Screening['action']>, string> = {
  referred: 'Referred',
  noted: 'Noted in file',
  test_ordered: 'Test ordered',
  dismissed: 'Dismissed',
};

/** Lab tests that fill a set of missing values, grouped by panel. */
export function testsForMissing(keys: string[]): { label: string; fields: string[] } {
  const bySection = new Map<string, string[]>();
  for (const k of keys) {
    const s = FIELD_BY_KEY[k]?.section ?? 'other';
    bySection.set(s, [...(bySection.get(s) ?? []), k]);
  }
  const names = keys.map((k) => fieldLabel(k));
  return { label: names.length === 1 ? capitalise(names[0]) : capitalise(names.slice(0, -1).join(', ') + ' and ' + names.at(-1)), fields: keys };
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** One line for a result, in any of its three kinds: risk, guideline check or skin condition. */
export function resultSummary(s: Screening): string {
  if (s.disease === 'skin') {
    const top = s.topConditions?.[0];
    return top ? `Most likely: ${top.label} (${Math.round(top.probability * 100)}%)` : (s.detail ?? '');
  }
  if (s.kind === 'guideline') return `${RISK_LABELS[s.level!]} (guideline check, not a model)`;
  return `${RISK_LABELS[s.level!]} risk (estimated ${Math.round((s.probability ?? 0) * 100)}%)`;
}

/** A reason in words. Risk results add "raised/lowered the risk"; guideline and skin reasons stand alone. */
export function reasonText(s: Screening, r: Screening['reasons'][number], first: boolean): string {
  if (s.kind === 'guideline') return r.label;
  if (s.disease === 'skin') {
    const top = s.topConditions?.[0]?.label ?? 'this condition';
    return `${r.label} ${r.direction === 'up' ? 'pointed towards' : 'pointed away from'} ${top}`;
  }
  return reasonSentence(r, first);
}

export function reasonSentence(r: Screening['reasons'][number], first: boolean): string {
  return `${r.label} ${r.direction === 'up' ? (first ? 'raised the risk most' : 'raised the risk') : first ? 'lowered the risk most' : 'lowered the risk'}`;
}

export function buildLetter(p: Patient, gp: User | null, s: Screening, values: VisitValues, prefs: UserPreferences): string {
  const disease = DISEASE_LABEL[s.disease].toLowerCase();
  const used = (s.kind === 'guideline' ? ['hba1c', 'fasting_glucose', 'ogtt_glucose'] : SCREENING_INPUTS[s.disease].required)
    .filter((k) => values[k])
    .map((k) => `- ${capitalise(fieldLabel(k))}: ${formatValue(k, values[k]!.value, prefs)} (${new Date(values[k]!.measuredAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })})`)
    .join('\n');
  const title = p.sex === 'female' ? 'Mrs' : 'Mr';
  return [
    `Dear colleague,`,
    '',
    `I would be grateful for your opinion on ${title} ${p.firstName} ${p.lastName}, ${ageAt(p.dateOfBirth)} years old (born ${p.dateOfBirth}, file ${p.fileNumber}).`,
    '',
    `During a routine visit, a ${disease} screening in our decision-support tool gave: ${resultSummary(s)}.`,
    s.kind === 'guideline' ? 'Values checked against the ADA thresholds:' : 'The main reasons were:',
    ...s.reasons.slice(0, 3).map((r, i) => `- ${reasonText(s, r, i === 0)}`),
    '',
    'Values used:',
    used,
    '',
    p.allergies ? `Allergies: ${p.allergies}` : 'Allergies: none recorded',
    p.familyHistory ? `Family history: ${p.familyHistory}` : '',
    '',
    'This result is decision support, not a diagnosis. Thank you for seeing this patient.',
    '',
    'Kind regards,',
    gp ? `${gp.title} ${gp.firstName} ${gp.lastName}`.trim() : '',
  ]
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
    .join('\n');
}
