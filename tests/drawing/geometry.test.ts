import { describe, expect, it } from 'vitest';
import {
  correlation,
  principalAxes,
  ramp,
  reflect,
  segmentsIntersect,
  signedArea,
  turnAngle,
} from '../../src/drawing/geometry';

describe('geometry', () => {
  it('ramp maps linearly and clamps', () => {
    expect(ramp(5, 0, 10)).toBe(0.5);
    expect(ramp(-1, 0, 10)).toBe(0);
    expect(ramp(11, 0, 10)).toBe(1);
    expect(ramp(2, 10, 0)).toBeCloseTo(0.8);
  });

  it('turnAngle is signed', () => {
    expect(turnAngle({ x: 1, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2);
    expect(turnAngle({ x: 1, y: 0 }, { x: 0, y: -1 })).toBeCloseTo(-Math.PI / 2);
  });

  it('signedArea of a unit square', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    expect(Math.abs(signedArea(sq))).toBe(1);
  });

  it('principalAxes finds the long direction', () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i + (i % 2) * 0.5 }));
    const pca = principalAxes(pts);
    expect(Math.abs(Math.cos(pca.angle - Math.PI / 4))).toBeCloseTo(1, 2);
    expect(pca.majorVariance).toBeGreaterThan(pca.minorVariance * 100);
  });

  it('reflect mirrors across an axis', () => {
    const r = reflect({ x: 1, y: 2 }, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(r.x).toBeCloseTo(1);
    expect(r.y).toBeCloseTo(-2);
  });

  it('segmentsIntersect: crossing, disjoint, parallel and shared-vertex cases', () => {
    const o = { x: 0, y: 0 };
    expect(segmentsIntersect(o, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 2, y: 0 })).toBe(true);
    expect(segmentsIntersect(o, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(false);
    expect(segmentsIntersect(o, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 2 })).toBe(false);
    // Crossing exactly at the start of both segments counts once…
    expect(segmentsIntersect(o, { x: 1, y: 1 }, o, { x: 1, y: -1 })).toBe(true);
    // …and not at their ends.
    expect(segmentsIntersect({ x: -1, y: -1 }, o, { x: -1, y: 1 }, o)).toBe(false);
  });

  it('correlation', () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(correlation([1, 2, 3], [5, 5, 5])).toBe(0);
  });
});
