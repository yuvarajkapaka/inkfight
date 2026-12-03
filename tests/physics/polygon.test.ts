import { describe, expect, it } from 'vitest';
import { signedArea, vec } from '../../src/drawing/geometry';
import {
  combineMass,
  convexHull,
  decomposeConvex,
  inertiaAbout,
  isConvex,
  polygonMass,
  thickSegment,
} from '../../src/physics/polygon';

const rect = (x: number, y: number, w: number, h: number) => [vec(x, y), vec(x + w, y), vec(x + w, y + h), vec(x, y + h)];

describe('thickSegment', () => {
  it('covers the segment with the given thickness, positively oriented', () => {
    const r = thickSegment(vec(0, 0), vec(100, 0), 8);
    expect(signedArea(r)).toBeCloseTo(800);
    expect(isConvex(r)).toBe(true);
  });

  it('extends past the ends when asked (so bends overlap)', () => {
    expect(signedArea(thickSegment(vec(0, 0), vec(0, 50), 4, 2, 2))).toBeCloseTo(4 * 54);
  });
});

describe('convexHull', () => {
  it('keeps only the outer corners', () => {
    const pts = [...rect(0, 0, 10, 10), vec(5, 5), vec(2, 8), vec(10, 5)];
    const hull = convexHull(pts);
    expect(hull).toHaveLength(4);
    expect(signedArea(hull)).toBeCloseTo(100);
  });
});

describe('decomposeConvex', () => {
  it('splits a concave L into convex pieces with the same total area', () => {
    const L = [vec(0, 0), vec(30, 0), vec(30, 10), vec(10, 10), vec(10, 40), vec(0, 40)];
    const pieces = decomposeConvex(L);
    expect(pieces.length).toBeGreaterThanOrEqual(2);
    for (const p of pieces) {
      expect(isConvex(p)).toBe(true);
      expect(signedArea(p)).toBeGreaterThan(0);
    }
    expect(pieces.reduce((s, p) => s + signedArea(p), 0)).toBeCloseTo(Math.abs(signedArea(L)));
  });

  it('returns a convex shape as a single piece, whatever its winding', () => {
    expect(decomposeConvex([...rect(0, 0, 20, 10)].reverse())).toHaveLength(1);
  });

  it('falls back to the hull for a self-crossing outline', () => {
    const bowtie = [vec(0, 0), vec(20, 20), vec(20, 0), vec(0, 20)];
    const pieces = decomposeConvex(bowtie);
    expect(pieces).toHaveLength(1);
    expect(signedArea(pieces[0]!)).toBeCloseTo(400);
  });
});

describe('mass properties', () => {
  it('matches the analytic rectangle', () => {
    const m = polygonMass(rect(10, 20, 40, 10), 0.5);
    expect(m.mass).toBeCloseTo(200);
    expect(m.centre.x).toBeCloseTo(30);
    expect(m.centre.y).toBeCloseTo(25);
    expect(m.inertia).toBeCloseTo((200 * (40 ** 2 + 10 ** 2)) / 12);
  });

  it('combines pieces with the parallel-axis theorem (a rod from 6 segments = one rod)', () => {
    const segments = Array.from({ length: 6 }, (_, i) => polygonMass(rect(i * 20, 0, 20, 5), 1));
    const whole = polygonMass(rect(0, 0, 120, 5), 1);
    const combined = combineMass(segments);
    expect(combined.mass).toBeCloseTo(whole.mass);
    expect(combined.inertia).toBeCloseTo(whole.inertia, 3);
    // What Matter's compound bodies do: sum each part's own inertia. Far too small.
    const naive = segments.reduce((s, p) => s + p.inertia, 0);
    expect(naive).toBeLessThan(whole.inertia / 20);
  });

  it('moves inertia to another point', () => {
    const m = polygonMass(rect(0, 0, 10, 10), 1);
    expect(inertiaAbout(m, vec(5, 15))).toBeCloseTo(m.inertia + m.mass * 100);
  });
});
