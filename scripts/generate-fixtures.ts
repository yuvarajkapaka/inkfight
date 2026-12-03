/**
 * Generates the classifier's data files from the seeded synthesizer:
 *
 *   src/drawing/data/templates.json      $P templates (clean-ish, seed A)
 *   tests/fixtures/drawings/<id>.json    test drawings (messier, seed B)
 *
 * Templates and test drawings use different seeds, so tests never see the
 * exact drawings the recognizer was given. Recorded human drawings (exported
 * from the Lab page) live alongside as `*.recorded.json` and are never
 * overwritten by this script.
 *
 *   npm run gen:fixtures
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ShapeFamily } from '../src/drawing/archetypes';
import { createRng, synthesize, SYNTH_SHAPES, type SynthShape } from '../src/drawing/synth';
import type { Drawing } from '../src/drawing/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const FAMILY_OF: Partial<Record<SynthShape, ShapeFamily>> = {
  spear: 'line',
  dagger: 'line',
  shield: 'circle',
  lightning: 'zigzag',
  whirlwind: 'spiral',
  whip: 'wave',
  arrowhead: 'triangle',
  hammer: 'blob',
  mace: 'mace',
};

const TEMPLATES_PER_SHAPE: Partial<Record<SynthShape, number>> = { spear: 6, dagger: 6 };
const DEFAULT_TEMPLATES = 12;
const FIXTURES_PER_SHAPE = 12;

const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Keep at most `max` evenly spaced raw samples so the files stay small. */
function thin<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max) return points.slice();
  return Array.from({ length: max }, (_, i) => points[Math.round((i * (points.length - 1)) / (max - 1))]!);
}

function templates() {
  const out: Array<{ family: ShapeFamily; strokes: number[][][] }> = [];
  SYNTH_SHAPES.forEach((shape, index) => {
    const family = FAMILY_OF[shape];
    if (!family) return;
    const rng = createRng(1000 + index);
    const count = TEMPLATES_PER_SHAPE[shape] ?? DEFAULT_TEMPLATES;
    for (let i = 0; i < count; i++) {
      const drawing = synthesize(shape, rng, { messiness: 0.1 + 0.3 * rng() });
      out.push({ family, strokes: drawing.map((s) => thin(s, 48).map((p) => [round(p.x), round(p.y)])) });
    }
  });
  return out;
}

function fixtures(shape: SynthShape, index: number) {
  const rng = createRng(9000 + index * 17);
  return {
    archetype: shape,
    samples: Array.from({ length: FIXTURES_PER_SHAPE }, (_, i) => {
      const messiness = 0.15 + 0.75 * (i / (FIXTURES_PER_SHAPE - 1));
      const drawing: Drawing = synthesize(shape, rng, { messiness });
      return {
        id: `${shape}-synthetic-${String(i + 1).padStart(2, '0')}`,
        source: 'synthetic',
        messiness: round(messiness, 2),
        strokes: drawing.map((s) => s.map((p) => [round(p.x), round(p.y), Math.round(p.t), round(p.pressure, 2)])),
      };
    }),
  };
}

function write(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data) + '\n');
  console.log('wrote', path.replace(root, '.'));
}

write(resolve(root, 'src/drawing/data/templates.json'), templates());
SYNTH_SHAPES.forEach((shape, i) => write(resolve(root, `tests/fixtures/drawings/${shape}.json`), fixtures(shape, i)));
