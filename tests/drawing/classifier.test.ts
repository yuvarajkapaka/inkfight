import { describe, expect, it } from 'vitest';
import { ARCHETYPES, type ArchetypeId } from '../../src/drawing/archetypes';
import { createRng, synthesize, SYNTH_SHAPES } from '../../src/drawing/synth';
import { defaultClassifier } from '../../src/drawing/templates';
import { loadFixtures } from '../helpers/fixtures';
import { circle, line } from '../helpers/shapes';

const classifier = defaultClassifier();
const fixtures = loadFixtures();

describe('classifier — fixture set', () => {
  it('has at least 10 sample drawings for every archetype', () => {
    for (const a of ARCHETYPES) {
      expect(fixtures.filter((f) => f.archetype === a).length, a).toBeGreaterThanOrEqual(10);
    }
  });

  const results = fixtures.map((f) => ({ f, c: classifier.classify(f.drawing) }));

  it.each(ARCHETYPES)('recognises %s drawings (≥ 80% per archetype)', (archetype: ArchetypeId) => {
    const mine = results.filter(({ f }) => f.archetype === archetype);
    const misses = mine.filter(({ c }) => c.archetype !== archetype);
    const detail = misses.map(({ f, c }) => `${f.id} → ${c.archetype} (${c.confidence.toFixed(2)})`).join('\n');
    expect(misses.length / mine.length, detail).toBeLessThanOrEqual(0.2);
  });

  it('is at least 95% accurate overall', () => {
    const correct = results.filter(({ f, c }) => f.archetype === c.archetype).length;
    expect(correct / results.length).toBeGreaterThanOrEqual(0.95);
  });
});

describe('classifier — generalisation', () => {
  it('stays above 95% on unseen synthetic drawings (fresh seed)', () => {
    const rng = createRng(424242);
    let correct = 0;
    let total = 0;
    for (const shape of SYNTH_SHAPES) {
      for (let i = 0; i < 12; i++) {
        const c = classifier.classify(synthesize(shape, rng, { messiness: 0.1 + 0.8 * rng() }));
        if (c.archetype === shape) correct++;
        total++;
      }
    }
    expect(correct / total).toBeGreaterThanOrEqual(0.95);
  });
});

describe('classifier — behaviour', () => {
  it('splits lines into spear or dagger by length', () => {
    expect(classifier.classify([line({ x: 50, y: 256 }, { x: 450, y: 256 })]).archetype).toBe('spear');
    expect(classifier.classify([line({ x: 200, y: 256 }, { x: 300, y: 256 })]).archetype).toBe('dagger');
  });

  it('rewards drawing skill: clean shapes score higher confidence than messy ones', () => {
    for (const shape of ['shield', 'arrowhead', 'lightning'] as const) {
      const avg = (messiness: number) => {
        const rng = createRng(99);
        let sum = 0;
        for (let i = 0; i < 10; i++) sum += classifier.classify(synthesize(shape, rng, { messiness })).confidence;
        return sum / 10;
      };
      expect(avg(0.1), shape).toBeGreaterThan(avg(1.0));
    }
  });

  it('never makes messy drawings useless: a very wobbly circle is still a shield', () => {
    const rng = createRng(5);
    let shields = 0;
    for (let i = 0; i < 10; i++) {
      if (classifier.classify(synthesize('shield', rng, { messiness: 1 })).archetype === 'shield') shields++;
    }
    expect(shields).toBeGreaterThanOrEqual(9);
  });

  it('turns unrecognisable scribbles into Wild objects and still reports the closest archetype', () => {
    const rng = createRng(3);
    const scribble = Array.from({ length: 80 }, () => ({ x: 150 + rng() * 200, y: 150 + rng() * 200 }));
    const c = classifier.classify([scribble]);
    expect(c.archetype).toBe('wild');
    expect(c.closest).not.toBe('wild');
    expect(c.confidence).toBeGreaterThan(0);
  });

  it('recognises a two-stroke mace in either stroke order', () => {
    const stick = line({ x: 100, y: 300 }, { x: 300, y: 300 });
    const ball = circle(335, 300, 40);
    expect(classifier.classify([stick, ball]).archetype).toBe('mace');
    expect(classifier.classify([ball, stick]).archetype).toBe('mace');
  });

  it('a big closed circle drawn with an extra small doodle is still a shield', () => {
    const c = classifier.classify([circle(256, 256, 120), line({ x: 250, y: 250 }, { x: 262, y: 262 })]);
    expect(c.archetype).toBe('shield');
  });

  it('returns scores for every archetype in [0, 1] and is deterministic', () => {
    const drawing = fixtures[0]!.drawing;
    const a = classifier.classify(drawing);
    const b = classifier.classify(drawing);
    expect(a.scores).toEqual(b.scores);
    for (const id of ARCHETYPES) {
      expect(a.scores[id]).toBeGreaterThanOrEqual(0);
      expect(a.scores[id]).toBeLessThanOrEqual(1);
    }
  });

  it('handles an empty drawing', () => {
    const c = classifier.classify([]);
    expect(c.archetype).toBe('wild');
  });
});
