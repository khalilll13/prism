/**
 * Builds the backend's demo data (backend/src/main/resources/seed/seed.json) from the front end's
 * demo generator, with every screening result computed by the real models.
 *
 * Run, with the ML service running on port 8000:
 *   npx tsx tools/make-seed.ts          (from the repository folder)
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSeed, RealPredictor } from '../frontend/src/app/core/mock/mock-seed';

const ML_URL = process.env['ML_URL'] ?? 'http://localhost:8000';
const SEEDED_ON = '2026-12-09';
let calls = 0;

const real: RealPredictor = (disease, values, age, sex) => {
  const plain: Record<string, unknown> = { age };
  for (const [k, v] of Object.entries(values)) if (v && v.value !== '' && v.value !== null) plain[k] = v.value;
  calls++;
  const answer = execFileSync('curl', ['-s', '-X', 'POST', `${ML_URL}/predict/${disease}`, '-H', 'Content-Type: application/json',
    '-d', JSON.stringify({ values: plain, sex })]).toString();
  const result = JSON.parse(answer);
  if (!result.disease) throw new Error(`The ${disease} model refused demo values: ${JSON.stringify(result.detail)}`);
  return result;
};

const seed = buildSeed(new Date(`${SEEDED_ON}T12:00:00Z`), real);
// the backend sets the passwords itself; the mock's credentials are not needed
const out = { ...seed, seededOn: SEEDED_ON, credentials: undefined, locks: undefined };
const file = resolve(__dirname, '../backend/src/main/resources/seed/seed.json');
writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`${seed.patients.length} patients, ${seed.visits.length} visits, ${seed.screenings.length} results (${calls} from the models) -> ${file}`);
