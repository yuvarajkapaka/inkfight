import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '../../src/drawing/archetypes';
import { median } from '../helpers/stats';
import { defaultClassifier } from '../../src/drawing/templates';
import type { Drawing } from '../../src/drawing/types';
import { planWeapon } from '../../src/physics/weaponPlan';
import { drawingQuality, weaponStats, type WeaponStats } from '../../src/physics/weaponStats';
import { loadFixtures } from '../helpers/fixtures';
import { circle } from '../helpers/shapes';

const classifier = defaultClassifier();
const fixtures = loadFixtures();

function stats(drawing: Drawing): WeaponStats {
  return weaponStats(planWeapon(drawing, classifier.classify(drawing))!);
}

const all = fixtures.map((f) => ({ archetype: f.archetype, stats: stats(f.drawing) }));
const medianOf = (a: ArchetypeId, pick: (s: WeaponStats) => number) =>
  median(all.filter((x) => x.archetype === a).map((x) => pick(x.stats)));

describe('weaponStats', () => {
  it('rates every fixture weapon 1–10 on each axis', () => {
    for (const { stats: s } of all) {
      for (const r of Object.values(s.ratings)) {
        expect(Number.isInteger(r)).toBe(true);
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(10);
      }
    }
  });

  it('uses the whole scale across the fixture set', () => {
    for (const key of ['reach', 'weight', 'speed'] as const) {
      const values = all.map((x) => x.stats.ratings[key]);
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThanOrEqual(6);
    }
  });

  it('gives spears more reach than daggers', () => {
    expect(medianOf('spear', (s) => s.reach)).toBeGreaterThan(2 * medianOf('dagger', (s) => s.reach));
  });

  it('makes daggers faster to swing than spears, and spears faster than hammers', () => {
    const speed = (a: ArchetypeId) => medianOf(a, (s) => s.ratings.speed);
    expect(speed('dagger')).toBeGreaterThan(speed('spear'));
    expect(speed('spear')).toBeGreaterThan(speed('hammer'));
  });

  it('makes a bigger shield heavier and slower', () => {
    const draw = (r: number): Drawing => [circle(256, 256, r).map((p, i) => ({ ...p, t: i * 8, pressure: 0.5 }))];
    const small = stats(draw(60));
    const big = stats(draw(140));
    expect(big.mass).toBeGreaterThan(small.mass);
    expect(big.swingInertia).toBeGreaterThan(small.swingInertia);
    expect(big.ratings.speed).toBeLessThan(small.ratings.speed);
  });
});

describe('drawingQuality', () => {
  it('rewards confident drawings but never cripples messy ones', () => {
    expect(drawingQuality('shield', 1)).toBeCloseTo(1.2);
    expect(drawingQuality('shield', 0.45)).toBeCloseTo(0.8);
    expect(drawingQuality('shield', 0.9)).toBeGreaterThan(drawingQuality('shield', 0.6));
    expect(drawingQuality('wild', 0.2)).toBe(1);
  });
});
