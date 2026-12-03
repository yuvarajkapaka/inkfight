/**
 * Prints a confusion matrix and per-archetype accuracy for the fixture set.
 * Useful while tuning rule thresholds:  npx tsx scripts/evaluate-classifier.ts [--verbose]
 */
import { ARCHETYPES } from '../src/drawing/archetypes';
import { defaultClassifier } from '../src/drawing/templates';
import { loadFixtures } from '../tests/helpers/fixtures';

const verbose = process.argv.includes('--verbose');
const classifier = defaultClassifier();
const fixtures = loadFixtures();
const matrix = new Map<string, Map<string, number>>();
let correct = 0;
const t0 = performance.now();
for (const f of fixtures) {
  const c = classifier.classify(f.drawing);
  const row = matrix.get(f.archetype) ?? new Map<string, number>();
  row.set(c.archetype, (row.get(c.archetype) ?? 0) + 1);
  matrix.set(f.archetype, row);
  if (c.archetype === f.archetype) correct++;
  else if (verbose) {
    const fam = Object.entries(c.families)
      .map(([k, v]) => `${k}:${v.rule.toFixed(2)}/${v.template.toFixed(2)}`)
      .join(' ');
    console.log(`✗ ${f.id} → ${c.archetype} (${c.confidence.toFixed(2)})  ${fam}`);
  }
}
const ms = (performance.now() - t0) / fixtures.length;
const short = (s: string) => s.slice(0, 5).padStart(6);
console.log('\n' + 'actual\got'.padEnd(11) + ARCHETYPES.map(short).join(''));
for (const a of ARCHETYPES) {
  const row = matrix.get(a);
  if (!row) continue;
  console.log(a.padEnd(11) + ARCHETYPES.map((b) => String(row.get(b) ?? '·').padStart(6)).join(''));
}
console.log(`\naccuracy ${correct}/${fixtures.length} = ${((100 * correct) / fixtures.length).toFixed(1)}%   (${ms.toFixed(1)} ms/drawing)`);

// Confidence distribution of correct answers: how close they are to the wild threshold.
const confs = fixtures
  .map((f) => ({ f, c: classifier.classify(f.drawing) }))
  .filter(({ f, c }) => c.archetype === f.archetype && f.archetype !== 'wild')
  .map(({ c }) => c.confidence)
  .sort((a, b) => a - b);
const pct = (p: number) => confs[Math.floor(p * (confs.length - 1))]!.toFixed(2);
console.log(`correct-answer confidence  min ${pct(0)}  p10 ${pct(0.1)}  median ${pct(0.5)}`);
