import { Disease } from '../config';
import { FieldValue, Readiness, Sex, VisitValues } from '../api/models';
import { DIABETES_GUIDELINE_INPUTS, MAX_MISSING_FOR_HINT, SCREENING_INPUTS } from './fields';

export function ageAt(dateOfBirth: string, at: Date = new Date()): number {
  const dob = new Date(dateOfBirth + 'T00:00:00');
  let age = at.getFullYear() - dob.getFullYear();
  const m = at.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < dob.getDate())) age--;
  return age;
}

export function bmi(weightKg: number, heightCm: number): number {
  const h = heightCm / 100;
  return Math.round((weightKg / (h * h)) * 10) / 10;
}

export function hasValue(v: FieldValue | null | undefined): boolean {
  return v !== null && v !== undefined && v !== '';
}

/** Readiness of one disease card for a set of values. Diabetes depends on sex:
 *  women need the model's inputs, men need any one of the guideline values. */
export function readinessFor(disease: Disease, values: VisitValues, sex: Sex | null): Readiness {
  if (disease === 'diabetes' && sex === 'male') {
    const any = DIABETES_GUIDELINE_INPUTS.some((k) => hasValue(values[k]?.value));
    return any ? { disease, state: 'ready', missing: [] } : { disease, state: 'missing', missing: DIABETES_GUIDELINE_INPUTS, anyOf: true };
  }
  const missing = SCREENING_INPUTS[disease].required.filter((k) => !hasValue(values[k]?.value));
  if (missing.length === 0) return { disease, state: 'ready', missing: [] };
  if (missing.length <= MAX_MISSING_FOR_HINT) return { disease, state: 'missing', missing };
  return { disease, state: 'not_started', missing };
}
