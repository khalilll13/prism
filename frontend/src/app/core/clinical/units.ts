// Unit conversion between the canonical (stored) unit and the user's display unit.
import { UserPreferences } from '../api/models';
import { FIELD_BY_KEY, NumberField } from './fields';

type Group = 'glucose' | 'creatinine';
const GROUP: Record<string, Group> = {
  fasting_glucose: 'glucose',
  ogtt_glucose: 'glucose',
  serum_creatinine: 'creatinine',
};
const FACTOR: Record<Group, { alt: string; factor: number; step: number }> = {
  glucose: { alt: 'mmol/L', factor: 1 / 18.016, step: 0.1 },
  creatinine: { alt: 'µmol/L', factor: 88.42, step: 1 },
};

export function unitGroup(key: string): Group | null {
  return GROUP[key] ?? null;
}

function usesAlt(key: string, prefs: Pick<UserPreferences, 'glucoseUnit' | 'creatinineUnit'>, override?: string): boolean {
  const g = GROUP[key];
  if (!g) return false;
  const chosen = override ?? (g === 'glucose' ? prefs.glucoseUnit : prefs.creatinineUnit);
  return chosen === FACTOR[g].alt;
}

export interface DisplaySpec {
  unit: string;
  step: number;
  hard: [number, number];
  normal: [number, number];
  decimals: number;
}

export function displaySpec(f: NumberField, prefs: Pick<UserPreferences, 'glucoseUnit' | 'creatinineUnit'>, override?: string): DisplaySpec {
  if (!usesAlt(f.key, prefs, override)) {
    return { unit: f.unit, step: f.step, hard: f.hard, normal: f.normal, decimals: decimalsOf(f.step) };
  }
  const { alt, factor, step } = FACTOR[GROUP[f.key]];
  const r = (x: number) => round(x * factor, decimalsOf(step));
  return { unit: alt, step, hard: [r(f.hard[0]), r(f.hard[1])], normal: [r(f.normal[0]), r(f.normal[1])], decimals: decimalsOf(step) };
}

export function toDisplay(key: string, canonical: number, prefs: Pick<UserPreferences, 'glucoseUnit' | 'creatinineUnit'>, override?: string): number {
  const f = FIELD_BY_KEY[key] as NumberField;
  if (!usesAlt(key, prefs, override)) return canonical;
  const { factor, step } = FACTOR[GROUP[key]];
  return round(canonical * factor, decimalsOf(step));
  void f;
}

export function fromDisplay(key: string, shown: number, prefs: Pick<UserPreferences, 'glucoseUnit' | 'creatinineUnit'>, override?: string): number {
  if (!usesAlt(key, prefs, override)) return shown;
  const f = FIELD_BY_KEY[key] as NumberField;
  return round(shown / FACTOR[GROUP[key]].factor, decimalsOf(f.step) + 1);
}

export function altUnits(key: string): [string, string] | null {
  const g = GROUP[key];
  if (!g) return null;
  return [(FIELD_BY_KEY[key] as NumberField).unit, FACTOR[g].alt];
}

function decimalsOf(step: number): number {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}
function round(x: number, d: number): number {
  const p = 10 ** d;
  return Math.round(x * p) / p;
}

/** Human readable value for any field, in the user's units. */
export function formatValue(key: string, value: unknown, prefs: Pick<UserPreferences, 'glucoseUnit' | 'creatinineUnit'>): string {
  const f = FIELD_BY_KEY[key];
  if (value === undefined || value === null || value === '') return '—';
  if (!f) return String(value);
  switch (f.kind) {
    case 'number': {
      const spec = displaySpec(f, prefs);
      const v = toDisplay(key, Number(value), prefs);
      return `${v}${spec.unit ? ' ' + spec.unit : ''}`;
    }
    case 'select':
      return f.options.find((o) => o.value === String(value))?.label ?? String(value);
    case 'boolean':
      return value === true || value === 'yes' ? (f.yes ?? 'Yes') : (f.no ?? 'No');
    case 'score':
      return `${value} / 3`;
  }
}
