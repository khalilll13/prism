// Mock prediction: simple deterministic rules so results look plausible and move when
// values move. It mimics the FastAPI contract (probability, level, reasons) and will be
// replaced by the real ensemble models. The numbers here are NOT clinical guidance.
import { Disease, levelFor } from '../config';
import { Screening, ScreeningReason, Sex, VisitValues } from '../api/models';
import { bmi } from '../clinical/derived';
import { SKIN_SIGNS } from '../clinical/fields';

interface Factor {
  feature: string;
  c: number; // contribution on the logit scale
  label: string;
}

interface Ctx {
  v: VisitValues;
  age: number;
  sex: Sex;
}

const num = (ctx: Ctx, k: string): number | null => {
  const x = ctx.v[k]?.value;
  return typeof x === 'number' ? x : typeof x === 'string' && x !== '' && !isNaN(+x) ? +x : null;
};
const str = (ctx: Ctx, k: string): string | null => {
  const x = ctx.v[k]?.value;
  return x === undefined || x === null || x === '' ? null : String(x);
};
const bool = (ctx: Ctx, k: string): boolean | null => {
  const x = ctx.v[k]?.value;
  return typeof x === 'boolean' ? x : x === 'yes' ? true : x === 'no' ? false : null;
};
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function ageFactor(ctx: Ctx, pivot: number, slope: number): Factor {
  const c = clamp((ctx.age - pivot) * slope, -0.8, 1.2);
  return { feature: 'age', c, label: c >= 0 ? `Age (${ctx.age})` : `Younger age (${ctx.age})` };
}

function numFactor(
  ctx: Ctx, key: string, pivot: number, slope: number, up: string, down: string, cap = 1.6,
): Factor | null {
  const x = num(ctx, key);
  if (x === null) return null;
  const c = clamp((x - pivot) * slope, -cap, cap);
  return { feature: key, c, label: c >= 0 ? up : down };
}

/** Factor contributions are multiplied by SCALE so most patients land in Low/Moderate. */
const SCALE = 0.5;
/** Shifts every baseline down a little so a typical patient is Low. */
const BIAS_SHIFT = -0.25;

const RULES: Record<Disease, { bias: number; factors: (ctx: Ctx) => (Factor | null)[]; detail?: (ctx: Ctx) => string | null }> = {
  heart: {
    bias: -0.7,
    factors: (ctx) => {
      const cp = str(ctx, 'chest_pain_type');
      const ecg = str(ctx, 'resting_ecg');
      const slope = str(ctx, 'st_slope');
      const angina = bool(ctx, 'exercise_angina');
      const fbs = num(ctx, 'fasting_glucose');
      const mhr = num(ctx, 'max_heart_rate');
      const expected = (220 - ctx.age) * 0.85;
      return [
        ageFactor(ctx, 52, 0.04),
        ctx.sex === 'male' ? { feature: 'sex', c: 0.35, label: 'Male sex' } : { feature: 'sex', c: -0.3, label: 'Female sex' },
        cp === 'asymptomatic' ? { feature: 'chest_pain_type', c: 1.0, label: 'Chest pain type: asymptomatic' }
          : cp === 'typical' ? { feature: 'chest_pain_type', c: 0.35, label: 'Typical angina' }
          : cp === 'atypical' ? { feature: 'chest_pain_type', c: -0.6, label: 'Atypical chest pain' }
          : cp === 'non_anginal' ? { feature: 'chest_pain_type', c: -0.45, label: 'Non-anginal chest pain' } : null,
        numFactor(ctx, 'systolic_bp', 132, 0.02, 'High blood pressure', 'Normal blood pressure', 0.9),
        numFactor(ctx, 'cholesterol', 205, 0.007, 'High cholesterol', 'Normal cholesterol', 1.0),
        fbs === null ? null : fbs > 120
          ? { feature: 'fasting_glucose', c: 0.4, label: 'Fasting blood sugar above 120 mg/dL' }
          : { feature: 'fasting_glucose', c: -0.1, label: 'Normal fasting blood sugar' },
        ecg === 'st_t' ? { feature: 'resting_ecg', c: 0.55, label: 'ST-T abnormality on resting ECG' }
          : ecg === 'lvh' ? { feature: 'resting_ecg', c: 0.3, label: 'Left ventricular hypertrophy on ECG' }
          : ecg === 'normal' ? { feature: 'resting_ecg', c: -0.2, label: 'Normal resting ECG' } : null,
        mhr === null ? null : (() => {
          const c = clamp((expected - mhr) * 0.03, -1, 1.4);
          return { feature: 'max_heart_rate', c, label: c >= 0 ? 'Low maximum heart rate on exercise' : 'Good maximum heart rate on exercise' };
        })(),
        angina === null ? null : angina
          ? { feature: 'exercise_angina', c: 1.0, label: 'Angina during exercise' }
          : { feature: 'exercise_angina', c: -0.5, label: 'No angina during exercise' },
        numFactor(ctx, 'oldpeak', 0.9, 0.6, 'Marked ST depression on exercise', 'Little or no ST depression'),
        slope === 'flat' ? { feature: 'st_slope', c: 0.8, label: 'Flat ST slope' }
          : slope === 'down' ? { feature: 'st_slope', c: 0.9, label: 'Downsloping ST segment' }
          : slope === 'up' ? { feature: 'st_slope', c: -0.7, label: 'Upsloping ST segment' } : null,
      ];
    },
  },

  diabetes: {
    bias: -1.0,
    factors: (ctx) => {
      const w = num(ctx, 'weight');
      const h = num(ctx, 'height');
      const b = w !== null && h !== null ? bmi(w, h) : null;
      const fam = bool(ctx, 'diabetes_family');
      const preg = num(ctx, 'pregnancies');
      return [
        numFactor(ctx, 'ogtt_glucose', 125, 0.035, 'High plasma glucose', 'Normal plasma glucose', 2.4),
        b === null ? null : (() => {
          const c = clamp((b - 27) * 0.1, -0.8, 1.4);
          return { feature: 'bmi', c, label: c >= 0 ? `High BMI (${b})` : `Healthy BMI (${b})` };
        })(),
        ageFactor(ctx, 36, 0.025),
        numFactor(ctx, 'diastolic_bp', 76, 0.012, 'High diastolic pressure', 'Normal diastolic pressure', 0.4),
        fam === null ? null : fam
          ? { feature: 'diabetes_family', c: 0.55, label: 'Diabetes in the family' }
          : { feature: 'diabetes_family', c: -0.35, label: 'No diabetes in the family' },
        ctx.sex === 'female' && preg !== null
          ? { feature: 'pregnancies', c: clamp((preg - 3) * 0.12, -0.3, 0.8), label: preg > 3 ? `${preg} pregnancies` : 'Few pregnancies' }
          : null,
        numFactor(ctx, 'insulin', 130, 0.003, 'High insulin', 'Normal insulin', 0.5),
        numFactor(ctx, 'triceps_skinfold', 25, 0.012, 'Thick triceps skinfold', 'Normal triceps skinfold', 0.3),
      ];
    },
  },

  kidney: {
    bias: -1.1,
    factors: (ctx) => {
      const cr = num(ctx, 'serum_creatinine');
      const alb = num(ctx, 'urine_albumin');
      const sg = num(ctx, 'urine_sg');
      const yes = (k: string, c: number, label: string, noC = 0, noLabel = '') => {
        const b = bool(ctx, k);
        if (b === null) return null;
        return b ? { feature: k, c, label } : noC ? { feature: k, c: noC, label: noLabel } : null;
      };
      return [
        cr === null ? null : cr > 1.3
          ? { feature: 'serum_creatinine', c: clamp((cr - 1.2) * 1.4, 0.3, 2.6), label: 'High serum creatinine' }
          : { feature: 'serum_creatinine', c: -0.6, label: 'Normal serum creatinine' },
        numFactor(ctx, 'haemoglobin', 12.8, -0.45, 'Low haemoglobin', 'Normal haemoglobin', 1.4),
        numFactor(ctx, 'blood_urea', 42, 0.02, 'High blood urea', 'Normal blood urea', 1.2),
        alb === null ? null : alb >= 1
          ? { feature: 'urine_albumin', c: 0.35 + alb * 0.3, label: 'Albumin in the urine' }
          : { feature: 'urine_albumin', c: -0.4, label: 'No albumin in the urine' },
        sg === null ? null : sg <= 1.01
          ? { feature: 'urine_sg', c: 0.9, label: 'Low urine specific gravity' }
          : sg >= 1.02 ? { feature: 'urine_sg', c: -0.55, label: 'Normal urine specific gravity' } : null,
        numFactor(ctx, 'systolic_bp', 132, 0.015, 'High blood pressure', 'Normal blood pressure', 0.7),
        yes('hypertension', 0.7, 'Known hypertension', -0.3, 'No hypertension'),
        yes('diabetes_known', 0.6, 'Known diabetes', -0.2, 'No diabetes'),
      ];
    },
  },

  liver: {
    bias: -0.9,
    factors: (ctx) => {
      const tp = num(ctx, 'total_proteins');
      const alb = num(ctx, 'albumin');
      const ag = tp !== null && alb !== null && tp - alb > 0 ? Math.round((alb / (tp - alb)) * 100) / 100 : null;
      return [
        numFactor(ctx, 'total_bilirubin', 1.1, 0.8, 'High total bilirubin', 'Normal total bilirubin', 2.0),
        numFactor(ctx, 'direct_bilirubin', 0.35, 1.3, 'High direct bilirubin', 'Normal direct bilirubin', 1.6),
        numFactor(ctx, 'alk_phos', 150, 0.004, 'High alkaline phosphatase', 'Normal alkaline phosphatase', 1.2),
        numFactor(ctx, 'alt', 48, 0.013, 'High ALT', 'Normal ALT', 1.5),
        numFactor(ctx, 'ast', 40, 0.012, 'High AST', 'Normal AST', 1.5),
        numFactor(ctx, 'albumin', 3.6, -0.7, 'Low albumin', 'Normal albumin', 1.0),
        ag === null ? null : ag < 1
          ? { feature: 'ag_ratio', c: 0.45, label: `Low albumin/globulin ratio (${ag})` }
          : { feature: 'ag_ratio', c: -0.25, label: 'Normal albumin/globulin ratio' },
        ageFactor(ctx, 45, 0.015),
        ctx.sex === 'male' ? { feature: 'sex', c: 0.15, label: 'Male sex' } : null,
      ];
    },
  },

  skin: {
    bias: -1.6,
    factors: (ctx) => {
      const labels: Record<string, string> = {
        erythema: 'Redness of the skin', scaling: 'Scaling', definite_borders: 'Lesions with definite borders',
        itching: 'Itching', koebner: 'Koebner phenomenon', polygonal_papules: 'Polygonal papules',
        follicular_papules: 'Follicular papules', oral_mucosal: 'Oral mucosal involvement',
        knee_elbow: 'Knee and elbow involvement', scalp: 'Scalp involvement',
      };
      const out: (Factor | null)[] = SKIN_SIGNS.map((k) => {
        const s = num(ctx, k);
        if (s === null) return null;
        return s === 0 ? { feature: k, c: -0.12, label: `No ${labels[k].toLowerCase()}` } : { feature: k, c: s * 0.32, label: labels[k] };
      });
      const fam = bool(ctx, 'skin_family_history');
      out.push(fam === null ? null : fam
        ? { feature: 'skin_family_history', c: 0.45, label: 'Family history of skin disease' }
        : { feature: 'skin_family_history', c: -0.2, label: 'No family history of skin disease' });
      return out;
    },
    detail: (ctx) => {
      const s = (k: string) => num(ctx, k) ?? 0;
      const groups: [string, number][] = [
        ['psoriasis', s('scaling') + s('knee_elbow') + s('scalp') + s('koebner') + s('definite_borders')],
        ['lichen planus', s('polygonal_papules') * 2 + s('oral_mucosal') * 2 + s('itching')],
        ['seborrheic dermatitis', s('erythema') + s('scaling') + s('scalp') * 1.2 - s('definite_borders') * 0.5],
        ['pityriasis rubra pilaris', s('follicular_papules') * 2.5 + s('knee_elbow') * 0.5],
        ['chronic dermatitis', s('itching') * 1.3 + s('erythema') * 0.8],
      ];
      groups.sort((a, b) => b[1] - a[1]);
      return groups[0][1] < 2 ? null : `Pattern most consistent with ${groups[0][0]}`;
    },
  },
};

export interface Prediction {
  probability: number;
  reasons: ScreeningReason[];
  detail: string | null;
  topConditions: { label: string; probability: number }[] | null;
}

const SKIN_GROUPS = ['psoriasis', 'seborrheic dermatitis', 'lichen planus', 'pityriasis rosea', 'chronic dermatitis', 'pityriasis rubra pilaris'];

/** Mock of the skin model: a softmax over simple pattern scores. */
function skinConditions(ctx: Ctx): { label: string; probability: number }[] {
  const s = (k: string) => num(ctx, k) ?? 0;
  const scores = [
    s('scaling') + s('knee_elbow') + s('scalp') + s('koebner') + s('definite_borders'),
    s('erythema') + s('scaling') + s('scalp') * 1.2 - s('definite_borders') * 0.5,
    s('polygonal_papules') * 2 + s('oral_mucosal') * 2 + s('itching'),
    s('erythema') + s('scaling') * 0.8,
    s('itching') * 1.3 + s('erythema') * 0.8,
    s('follicular_papules') * 2.5 + s('knee_elbow') * 0.5,
  ];
  const ex = scores.map((x) => Math.exp(x * 0.8));
  const sum = ex.reduce((a, b) => a + b, 0);
  return ex.map((e, i) => ({ label: SKIN_GROUPS[i], probability: Math.round((e / sum) * 100) / 100 }))
    .sort((a, b) => b.probability - a.probability).slice(0, 3);
}

export function predict(disease: Disease, values: VisitValues, age: number, sex: Sex): Prediction {
  const ctx: Ctx = { v: values, age, sex };
  const rule = RULES[disease];
  const factors = rule.factors(ctx).filter((f): f is Factor => f !== null && Math.abs(f.c) > 0.005);
  const z = rule.bias + BIAS_SHIFT + SCALE * factors.reduce((s, f) => s + f.c, 0);
  const probability = Math.round(clamp(1 / (1 + Math.exp(-z)), 0.02, 0.97) * 100) / 100;
  const total = factors.reduce((s, f) => s + Math.abs(f.c), 0) || 1;
  const reasons = factors
    .sort((a, b) => Math.abs(b.c) - Math.abs(a.c))
    .map<ScreeningReason>((f) => ({
      feature: f.feature,
      label: f.label,
      direction: f.c >= 0 ? 'up' : 'down',
      weight: Math.round((Math.abs(f.c) / total) * 100) / 100,
    }));
  if (disease === 'skin') {
    const top = skinConditions(ctx);
    return { probability: top[0].probability, reasons: reasons.slice(0, 6), detail: `Most likely: ${top[0].label}`, topConditions: top };
  }
  return { probability, reasons, detail: null, topConditions: null };
}

/** Diabetes for men: the ADA guideline check (same rules as ml-service/app/guideline.py). */
export function guidelineCheck(values: VisitValues): Omit<Screening, 'id' | 'visitId' | 'patientId' | 'createdAt' | 'action' | 'actionNote'> | null {
  const tests: [string, string, string, number, number][] = [
    ['hba1c', 'HbA1c', '%', 5.7, 6.5],
    ['fasting_glucose', 'Fasting glucose', 'mg/dL', 100, 126],
    ['ogtt_glucose', 'Glucose 2 h after the glucose test', 'mg/dL', 140, 200],
  ];
  const order = { normal: 0, prediabetes: 1, diabetes: 2 } as const;
  const found = tests
    .filter(([k]) => typeof values[k]?.value === 'number')
    .map(([k, words, unit, pre, dia]) => {
      const v = values[k]!.value as number;
      const cat = v < pre ? 'normal' : v < dia ? 'prediabetes' : 'diabetes';
      const shown = unit === '%' ? `${v}%` : `${v} ${unit}`;
      return { cat, reason: { feature: k, label: `Guideline check (not a model): ${words} ${shown} is in the ${cat} range`, direction: (cat === 'normal' ? 'down' : 'up') as 'up' | 'down', weight: 0 } };
    })
    .sort((a, b) => order[b.cat as keyof typeof order] - order[a.cat as keyof typeof order]);
  if (!found.length) return null;
  const worst = found[0].cat;
  return {
    disease: 'diabetes', kind: 'guideline', probability: null,
    level: worst === 'normal' ? 'low' : worst === 'prediabetes' ? 'moderate' : 'high',
    reasons: found.map((f) => f.reason), detail: null, modelVersion: 'guideline-ada', topConditions: null,
    note: 'Prism\'s diabetes model was trained on women only.', filledWithTypical: [],
  };
}

export function toScreening(
  p: Prediction, disease: Disease, ids: { id: string; visitId: string; patientId: string }, createdAt: string,
): Screening {
  return {
    ...ids,
    disease,
    kind: 'model',
    probability: p.probability,
    level: disease === 'skin' ? null : levelFor(p.probability),
    reasons: p.reasons,
    detail: p.detail,
    topConditions: p.topConditions,
    suggestion: disease === 'skin' ? (p.probability < 0.6 ? 'Refer to a dermatologist: the pattern is not clear-cut.' : 'A dermatology referral can confirm the condition.') : null,
    suggestRefer: disease === 'skin' ? p.probability < 0.6 : null,
    filledWithTypical: [],
    note: null,
    modelVersion: `${disease}-mock-2026-11`,
    createdAt,
    action: null,
    actionNote: null,
  };
}
