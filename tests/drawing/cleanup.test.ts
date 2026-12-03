import { describe, expect, it } from 'vitest';
import { cleanStroke, dedupe, movingAverage, rdp, resampleBySpacing, resampleCount } from '../../src/drawing/cleanup';
import { dist, pathLength } from '../../src/drawing/geometry';
import { circle, line, polygon } from '../helpers/shapes';

describe('dedupe', () => {
  it('removes near-duplicate consecutive points but keeps the true endpoint', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0.1, y: 0 },
      { x: 5, y: 0 },
      { x: 5.2, y: 0 },
    ];
    const out = dedupe(pts, 0.5);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[1]).toEqual({ x: 5.2, y: 0 });
  });

  it('handles empty input', () => {
    expect(dedupe([])).toEqual([]);
  });
});

describe('resampleCount', () => {
  it('returns exactly n evenly spaced points that preserve the endpoints', () => {
    // Deliberately uneven input spacing.
    const pts = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 90, y: 0 },
      { x: 100, y: 0 },
    ];
    const out = resampleCount(pts, 11);
    expect(out).toHaveLength(11);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[10]).toEqual({ x: 100, y: 0 });
    for (let i = 1; i < out.length; i++) expect(dist(out[i - 1]!, out[i]!)).toBeCloseTo(10, 5);
  });

  it('keeps the shape of curves', () => {
    const c = circle(0, 0, 100);
    const out = resampleCount(c, 64);
    for (const p of out) expect(Math.hypot(p.x, p.y)).toBeCloseTo(100, 0);
  });

  it('copes with degenerate input', () => {
    expect(resampleCount([], 5)).toEqual([]);
    expect(resampleCount([{ x: 1, y: 1 }], 3)).toHaveLength(3);
  });
});

describe('resampleBySpacing', () => {
  it('produces points about `spacing` apart', () => {
    const out = resampleBySpacing(line({ x: 0, y: 0 }, { x: 200, y: 0 }, 3), 10);
    expect(out).toHaveLength(21);
  });
});

describe('movingAverage', () => {
  it('pins the endpoints of open strokes', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ];
    const out = movingAverage(pts, 1);
    expect(out[0]).toEqual(pts[0]);
    expect(out[2]).toEqual(pts[2]);
    expect(out[1]!.y).toBeCloseTo(10 / 3);
  });

  it('reduces jitter', () => {
    const jittery = Array.from({ length: 100 }, (_, i) => ({ x: i, y: i % 2 === 0 ? 2 : -2 }));
    const out = movingAverage(jittery, 2);
    const maxY = Math.max(...out.slice(1, -1).map((p) => Math.abs(p.y)));
    expect(maxY).toBeLessThan(1);
  });
});

describe('rdp', () => {
  it('collapses a straight line to its two endpoints', () => {
    const out = rdp(line({ x: 0, y: 0 }, { x: 300, y: 100 }), 1);
    expect(out).toHaveLength(2);
  });

  it('keeps polygon corners', () => {
    const square = polygon([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]);
    const out = rdp(square, 2);
    expect(out).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]);
  });
});

describe('cleanStroke', () => {
  it('produces an evenly spaced path and a much simpler outline', () => {
    const c = circle(256, 256, 100, 1, 400);
    const cleaned = cleanStroke(c);
    expect(cleaned.length).toBeCloseTo(pathLength(c), -1);
    expect(cleaned.simplified.length).toBeLessThan(cleaned.points.length / 4);
    expect(cleaned.simplified.length).toBeGreaterThan(8);
  });
});
