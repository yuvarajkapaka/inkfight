import { describe, expect, it } from 'vitest';
import { greedyCloudMatch, matchAll, normalizeCloud, PDOLLAR_POINTS } from '../../src/drawing/pdollar';
import { circle, line, polygon, rotate, zigzag } from '../helpers/shapes';

const triangle = polygon([
  { x: 256, y: 100 },
  { x: 400, y: 350 },
  { x: 112, y: 350 },
  { x: 256, y: 100 },
]);

describe('$P normalisation', () => {
  it('resamples to a fixed size, centred on the origin and scaled to the unit box', () => {
    const cloud = normalizeCloud([circle(300, 200, 80)]);
    expect(cloud).toHaveLength(PDOLLAR_POINTS);
    const cx = cloud.reduce((s, p) => s + p.x, 0) / cloud.length;
    const cy = cloud.reduce((s, p) => s + p.y, 0) / cloud.length;
    expect(cx).toBeCloseTo(0, 5);
    expect(cy).toBeCloseTo(0, 5);
    const xs = cloud.map((p) => p.x);
    const ys = cloud.map((p) => p.y);
    expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(1, 5);
  });

  it('never bridges two strokes when resampling', () => {
    const cloud = normalizeCloud([line({ x: 0, y: 0 }, { x: 100, y: 0 }), line({ x: 0, y: 200 }, { x: 100, y: 200 })]);
    expect(new Set(cloud.map((p) => p.id))).toEqual(new Set([0, 1]));
  });
});

describe('$P matching', () => {
  it('a cloud matches itself perfectly', () => {
    const c = normalizeCloud([triangle]);
    expect(greedyCloudMatch(c, c)).toBeCloseTo(0, 6);
  });

  it('is invariant to size and position', () => {
    const a = normalizeCloud([triangle]);
    const b = normalizeCloud([triangle.map((p) => ({ x: p.x * 0.3 + 40, y: p.y * 0.3 - 10 }))]);
    expect(greedyCloudMatch(a, b)).toBeLessThan(0.05);
  });

  it('is invariant to rotation (principal-axis alignment + 180° flip)', () => {
    const templates = [
      { label: 'zigzag', cloud: normalizeCloud([zigzag(5, 300, 80)]) },
      { label: 'circle', cloud: normalizeCloud([circle(256, 256, 100)]) },
      { label: 'line', cloud: normalizeCloud([line({ x: 0, y: 0 }, { x: 300, y: 0 })]) },
    ];
    for (const angle of [0.4, 1.3, 2.5, 3.9]) {
      const d = matchAll(normalizeCloud([rotate(zigzag(5, 300, 80), angle)]), templates);
      expect(d.get('zigzag')!).toBeLessThan(d.get('circle')!);
      expect(d.get('zigzag')!).toBeLessThan(d.get('line')!);
      expect(d.get('zigzag')!).toBeLessThan(0.3);
    }
  });

  it('ignores stroke order and direction', () => {
    const stick = line({ x: 100, y: 300 }, { x: 300, y: 300 });
    const ball = circle(330, 300, 40);
    const a = normalizeCloud([stick, ball]);
    const b = normalizeCloud([ball.slice().reverse(), stick.slice().reverse()]);
    expect(greedyCloudMatch(a, b)).toBeLessThan(0.25);
  });

  it('tells different shapes apart', () => {
    const c = normalizeCloud([circle(256, 256, 100)]);
    const t = normalizeCloud([triangle]);
    expect(greedyCloudMatch(c, t)).toBeGreaterThan(0.4);
  });
});
