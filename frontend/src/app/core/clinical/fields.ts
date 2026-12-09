// Every value the five screenings use (app-build-prompt, section 3).
// Canonical units are stored; display units are converted in the form.
// The keys are the ones the ML service expects (ml-service/app/diseases/*.py).
import { Disease } from '../config';
import { Sex } from '../api/models';

export type FieldSection = 'vitals' | 'sugar' | 'kidney' | 'liver' | 'heart' | 'skin';

export const SECTION_LABELS: Record<FieldSection, string> = {
  vitals: 'Vitals',
  sugar: 'Blood sugar',
  kidney: 'Kidney panel',
  liver: 'Liver panel',
  heart: 'Heart and exercise test',
  skin: 'Skin examination',
};

interface BaseField {
  key: string;
  label: string;
  section: FieldSection;
  /** Short name used in "Add …" readiness links. */
  short?: string;
  /** Only shown for this sex (pregnancies). */
  onlyFor?: Sex;
}
export interface NumberField extends BaseField {
  kind: 'number';
  unit: string;
  step: number;
  /** Impossible outside this range: blocked. */
  hard: [number, number];
  /** Usual range: outside shows a soft warning. */
  normal: [number, number];
}
export interface SelectField extends BaseField {
  kind: 'select';
  options: { value: string; label: string }[];
}
export interface BooleanField extends BaseField {
  kind: 'boolean';
  yes?: string;
  no?: string;
}
export interface ScoreField extends BaseField {
  kind: 'score'; // 0–3 clinical sign
}
export type FieldDef = NumberField | SelectField | BooleanField | ScoreField;

const YN = { yes: 'Yes', no: 'No' };

export const FIELDS: FieldDef[] = [
  // Vitals
  { key: 'systolic_bp', label: 'Resting systolic blood pressure', short: 'resting blood pressure', section: 'vitals', kind: 'number', unit: 'mmHg', step: 1, hard: [50, 300], normal: [90, 139] },
  { key: 'diastolic_bp', label: 'Diastolic blood pressure', short: 'diastolic pressure', section: 'vitals', kind: 'number', unit: 'mmHg', step: 1, hard: [20, 200], normal: [60, 89] },
  { key: 'weight', label: 'Weight', short: 'weight', section: 'vitals', kind: 'number', unit: 'kg', step: 0.1, hard: [20, 300], normal: [40, 120] },
  { key: 'height', label: 'Height', short: 'height', section: 'vitals', kind: 'number', unit: 'cm', step: 1, hard: [100, 230], normal: [145, 200] },
  { key: 'pregnancies', label: 'Number of pregnancies', short: 'number of pregnancies', section: 'vitals', kind: 'number', unit: '', step: 1, hard: [0, 25], normal: [0, 8], onlyFor: 'female' },
  { key: 'diabetes_family', label: 'Family history of diabetes (parent or sibling)', short: 'family history of diabetes', section: 'vitals', kind: 'boolean', ...YN },
  { key: 'triceps_skinfold', label: 'Triceps skinfold thickness', short: 'skinfold', section: 'vitals', kind: 'number', unit: 'mm', step: 1, hard: [1, 100], normal: [8, 40] },

  // Blood sugar
  { key: 'ogtt_glucose', label: 'Glucose 2 h after a 75 g oral glucose tolerance test', short: 'glucose 2 h after the glucose test (OGTT)', section: 'sugar', kind: 'number', unit: 'mg/dL', step: 1, hard: [20, 900], normal: [70, 139] },
  { key: 'insulin', label: 'Insulin, 2 h', short: 'insulin', section: 'sugar', kind: 'number', unit: 'µU/mL', step: 1, hard: [0, 1000], normal: [16, 166] },
  { key: 'fasting_glucose', label: 'Fasting blood glucose', short: 'fasting glucose', section: 'sugar', kind: 'number', unit: 'mg/dL', step: 1, hard: [20, 900], normal: [70, 99] },
  { key: 'hba1c', label: 'HbA1c', short: 'HbA1c', section: 'sugar', kind: 'number', unit: '%', step: 0.1, hard: [3, 20], normal: [4, 5.6] },

  // Kidney panel: the 6 routine tests of the kidney model
  { key: 'haemoglobin', label: 'Haemoglobin', short: 'haemoglobin', section: 'kidney', kind: 'number', unit: 'g/dL', step: 0.1, hard: [2, 25], normal: [12, 17] },
  { key: 'urine_sg', label: 'Urine specific gravity', short: 'urine specific gravity', section: 'kidney', kind: 'select',
    options: ['1.005', '1.010', '1.015', '1.020', '1.025'].map((v) => ({ value: v, label: v })) },
  { key: 'urine_albumin', label: 'Urine albumin (dipstick 0–5)', short: 'urine albumin', section: 'kidney', kind: 'select',
    options: ['0', '1', '2', '3', '4', '5'].map((v) => ({ value: v, label: v })) },
  { key: 'serum_creatinine', label: 'Serum creatinine', short: 'serum creatinine', section: 'kidney', kind: 'number', unit: 'mg/dL', step: 0.01, hard: [0.1, 25], normal: [0.6, 1.3] },
  { key: 'hypertension', label: 'High blood pressure (known)', short: 'high blood pressure (yes/no)', section: 'kidney', kind: 'boolean', ...YN },
  { key: 'diabetes_known', label: 'Diabetes (known)', short: 'diabetes (yes/no)', section: 'kidney', kind: 'boolean', ...YN },

  // Liver panel
  { key: 'total_bilirubin', label: 'Total bilirubin', short: 'total bilirubin', section: 'liver', kind: 'number', unit: 'mg/dL', step: 0.1, hard: [0, 80], normal: [0.1, 1.2] },
  { key: 'direct_bilirubin', label: 'Direct bilirubin', short: 'direct bilirubin', section: 'liver', kind: 'number', unit: 'mg/dL', step: 0.1, hard: [0, 40], normal: [0, 0.3] },
  { key: 'alk_phos', label: 'Alkaline phosphatase', short: 'alkaline phosphatase', section: 'liver', kind: 'number', unit: 'IU/L', step: 1, hard: [10, 3000], normal: [44, 147] },
  { key: 'alt', label: 'ALT (alanine aminotransferase)', short: 'ALT', section: 'liver', kind: 'number', unit: 'IU/L', step: 1, hard: [1, 5000], normal: [7, 56] },
  { key: 'ast', label: 'AST (aspartate aminotransferase)', short: 'AST', section: 'liver', kind: 'number', unit: 'IU/L', step: 1, hard: [1, 6000], normal: [10, 40] },
  { key: 'total_proteins', label: 'Total proteins', short: 'total proteins', section: 'liver', kind: 'number', unit: 'g/dL', step: 0.1, hard: [2, 12], normal: [6, 8.3] },
  { key: 'albumin', label: 'Albumin', short: 'albumin', section: 'liver', kind: 'number', unit: 'g/dL', step: 0.1, hard: [0.5, 7], normal: [3.5, 5] },

  // Heart and exercise test
  { key: 'chest_pain_type', label: 'Chest pain type', short: 'chest pain type', section: 'heart', kind: 'select', options: [
    { value: 'typical', label: 'Typical angina' },
    { value: 'atypical', label: 'Atypical angina' },
    { value: 'non_anginal', label: 'Non-anginal pain' },
    { value: 'asymptomatic', label: 'Asymptomatic' },
  ] },
  { key: 'max_heart_rate', label: 'Maximum heart rate (exercise test)', short: 'maximum heart rate', section: 'heart', kind: 'number', unit: 'bpm', step: 1, hard: [50, 240], normal: [100, 200] },
  { key: 'exercise_angina', label: 'Exercise-induced angina', short: 'exercise angina', section: 'heart', kind: 'boolean', ...YN },
  { key: 'oldpeak', label: 'ST depression (oldpeak)', short: 'ST depression', section: 'heart', kind: 'number', unit: 'mm', step: 0.1, hard: [-3, 8], normal: [0, 2] },
  { key: 'st_slope', label: 'ST slope', short: 'ST slope', section: 'heart', kind: 'select', options: [
    { value: 'up', label: 'Upsloping' },
    { value: 'flat', label: 'Flat' },
    { value: 'down', label: 'Downsloping' },
  ] },
  { key: 'cholesterol', label: 'Serum cholesterol', short: 'cholesterol', section: 'heart', kind: 'number', unit: 'mg/dL', step: 1, hard: [50, 800], normal: [120, 200] },
  { key: 'resting_ecg', label: 'Resting ECG', short: 'resting ECG', section: 'heart', kind: 'select', options: [
    { value: 'normal', label: 'Normal' },
    { value: 'st_t', label: 'ST-T wave abnormality' },
    { value: 'lvh', label: 'Left ventricular hypertrophy' },
  ] },

  // Skin examination (clinical attributes only, each scored 0–3)
  { key: 'erythema', label: 'Erythema', section: 'skin', kind: 'score' },
  { key: 'scaling', label: 'Scaling', section: 'skin', kind: 'score' },
  { key: 'definite_borders', label: 'Definite borders', section: 'skin', kind: 'score' },
  { key: 'itching', label: 'Itching', section: 'skin', kind: 'score' },
  { key: 'koebner', label: 'Koebner phenomenon', section: 'skin', kind: 'score' },
  { key: 'polygonal_papules', label: 'Polygonal papules', section: 'skin', kind: 'score' },
  { key: 'follicular_papules', label: 'Follicular papules', section: 'skin', kind: 'score' },
  { key: 'oral_mucosal', label: 'Oral mucosal involvement', section: 'skin', kind: 'score' },
  { key: 'knee_elbow', label: 'Knee and elbow involvement', section: 'skin', kind: 'score' },
  { key: 'scalp', label: 'Scalp involvement', section: 'skin', kind: 'score' },
  { key: 'skin_family_history', label: 'Family history of skin disease', short: 'family history (skin)', section: 'skin', kind: 'boolean', ...YN },
];

export const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

export const SKIN_SIGNS = [
  'erythema', 'scaling', 'definite_borders', 'itching', 'koebner', 'polygonal_papules',
  'follicular_papules', 'oral_mucosal', 'knee_elbow', 'scalp',
];

/**
 * Values each screening needs (brief, section 3). Age and sex come from the patient record.
 * `required` decides readiness; `optional` values are filled with a typical value when empty.
 */
export const SCREENING_INPUTS: Record<Disease, { required: string[]; optional: string[] }> = {
  heart: {
    required: ['chest_pain_type', 'systolic_bp', 'max_heart_rate', 'exercise_angina', 'oldpeak', 'st_slope'],
    optional: ['cholesterol', 'fasting_glucose', 'resting_ecg'],
  },
  diabetes: {
    // Women: the D9 model. Men: see DIABETES_GUIDELINE_INPUTS.
    required: ['ogtt_glucose', 'weight', 'height', 'diastolic_bp', 'pregnancies', 'diabetes_family'],
    optional: ['insulin', 'triceps_skinfold'],
  },
  kidney: {
    required: ['haemoglobin', 'urine_sg', 'urine_albumin', 'serum_creatinine', 'hypertension', 'diabetes_known'],
    optional: [],
  },
  liver: {
    required: ['total_bilirubin', 'direct_bilirubin', 'alk_phos', 'alt', 'ast', 'total_proteins', 'albumin'],
    optional: [],
  },
  skin: {
    required: [...SKIN_SIGNS, 'skin_family_history'],
    optional: [],
  },
};

/** Men: Prism's diabetes model was trained on women only, so men get the ADA guideline check
 *  on whichever of these values is present. */
export const DIABETES_GUIDELINE_INPUTS = ['hba1c', 'fasting_glucose', 'ogtt_glucose'];

/** A card with more missing required values than this is "not started". */
export const MAX_MISSING_FOR_HINT = 2;

export function fieldLabel(key: string): string {
  const f = FIELD_BY_KEY[key];
  return f?.short ?? f?.label.toLowerCase() ?? key;
}

/** Inputs a disease uses for this patient (diabetes depends on sex). */
export function inputsFor(disease: Disease, sex: Sex | null): string[] {
  if (disease === 'diabetes' && sex === 'male') return DIABETES_GUIDELINE_INPUTS;
  return [...SCREENING_INPUTS[disease].required, ...SCREENING_INPUTS[disease].optional];
}
