import { describe, expect, it } from 'vitest';
import { extractDrawingFeatures, extractFeatures } from '../../src/drawing/features';
import { createRng, synthesize, type SynthShape } from '../../src/drawing/synth';
import { circle, figureEight, line, polygon, rotate, spiral, wave, zigzag } from '../helpers/shapes';

const deg = (d: number) => (d * Math.PI) / 180;

describe('extractFeatures — ideal shapes', () => {
  it('straight line: straight, open, no corners, very elongated', () => {
    const f = extractFeatures(line({ x: 50, y: 100 }, { x: 450, y: 300 }));
    expect(f.length).toBeCloseTo(Math.hypot(400, 200), 0);
    expect(f.straightness).toBeCloseTo(1, 3);
    expect(f.isClosed).toBe(false);
    expect(f.cornerCount).toBe(0);
    expect(f.curvatureSignChanges).toBe(0);
    expect(f.selfIntersections).toBe(0);
    expect(f.elongation).toBeGreaterThan(20);
    expect(f.symmetry).toBeGreaterThan(0.9);
  });

  it('circle: closed, one winding, round, no corners', () => {
    const f = extractFeatures(circle(256, 256, 100));
    expect(f.isClosed).toBe(true);
    expect(f.closedness).toBeCloseTo(1);
    expect(f.windings).toBeCloseTo(1, 1);
    expect(f.circularity).toBeGreaterThan(0.95);
    expect(f.radialDeviation).toBeLessThan(0.03);
    expect(f.cornerCount).toBe(0);
    expect(f.area).toBeCloseTo(Math.PI * 100 * 100, -3);
    expect(f.fillRatio).toBeCloseTo(Math.PI / 4, 1);
    expect(f.symmetry).toBeGreaterThan(0.9);
  });

  it('circle with overshoot still counts as closed (and the overshoot is trimmed)', () => {
    const f = extractFeatures(circle(256, 256, 100, 1.2));
    expect(f.isClosed).toBe(true);
    expect(f.circularity).toBeGreaterThan(0.9);
  });

  it('an arc ("C") is not closed', () => {
    const f = extractFeatures(circle(256, 256, 100, 0.7));
    expect(f.isClosed).toBe(false);
  });

  it('triangle: closed with three corners turning the same way', () => {
    const tri = polygon([
      { x: 256, y: 100 },
      { x: 400, y: 350 },
      { x: 112, y: 350 },
      { x: 256, y: 100 },
    ]);
    const f = extractFeatures(tri);
    expect(f.isClosed).toBe(true);
    expect(f.cornerCount).toBe(3);
    expect(f.alternatingCorners).toBe(0);
    expect(f.fillRatio).toBeCloseTo(0.5, 1);
  });

  it('square: four corners, fills its bounding rectangle — at any rotation', () => {
    const square = polygon([
      { x: 156, y: 156 },
      { x: 356, y: 156 },
      { x: 356, y: 356 },
      { x: 156, y: 356 },
      { x: 156, y: 156 },
    ]);
    for (const angle of [0, deg(30), deg(45)]) {
      const f = extractFeatures(rotate(square, angle));
      expect(f.cornerCount).toBe(4);
      expect(f.fillRatio).toBeGreaterThan(0.9);
      expect(f.circularity).toBeCloseTo(Math.PI / 4, 1);
    }
  });

  it('zigzag: open, alternating sharp corners', () => {
    const f = extractFeatures(zigzag(6, 360, 80));
    expect(f.isClosed).toBe(false);
    expect(f.cornerCount).toBe(5);
    expect(f.alternatingCorners).toBe(4);
    expect(f.curvatureSignChanges).toBeGreaterThanOrEqual(4);
  });

  it('wave: bends back and forth smoothly, without sharp corners', () => {
    const f = extractFeatures(wave(3, 400, 30));
    expect(f.cornerCount).toBe(0);
    expect(f.curvatureSignChanges).toBeGreaterThanOrEqual(4);
    expect(f.straightness).toBeLessThan(0.9);
    expect(f.isClosed).toBe(false);
  });

  it('spiral: winds more than twice with radius steadily growing; not closed', () => {
    const f = extractFeatures(spiral(2.5, 10, 120));
    expect(f.windings).toBeGreaterThan(2.2);
    expect(f.radialTrend).toBeGreaterThan(0.8);
    expect(f.isClosed).toBe(false);
    // The tight centre can register as one corner at sampling resolution.
    expect(f.cornerCount).toBeLessThanOrEqual(1);
  });

  it('figure eight: one self-intersection', () => {
    const f = extractFeatures(figureEight(150));
    expect(f.selfIntersections).toBe(1);
  });

  it('stick with a loop at the end: detects the end loop and a straight stem', () => {
    const stick = line({ x: 100, y: 400 }, { x: 300, y: 200 }, 60);
    // Loop that starts and ends at the stick's tip.
    const loop = circle(300 + 35, 200 - 35, 50, 1, 80, Math.PI * 0.75).map((p) => p);
    const f = extractFeatures([...stick, ...loop]);
    expect(f.endLoop).not.toBeNull();
    expect(f.endLoop!.at).toBe('end');
    expect(f.endLoop!.stemStraightness).toBeGreaterThan(0.95);
    expect(f.endLoop!.loopFraction).toBeGreaterThan(0.3);
  });

  it('is invariant to drawing direction for orientation-free measures', () => {
    const tri = polygon([
      { x: 256, y: 100 },
      { x: 400, y: 350 },
      { x: 112, y: 350 },
      { x: 256, y: 100 },
    ]);
    const a = extractFeatures(tri);
    const b = extractFeatures([...tri].reverse());
    expect(b.cornerCount).toBe(a.cornerCount);
    expect(b.area).toBeCloseTo(a.area, 0);
    expect(b.signedTurning).toBeCloseTo(-a.signedTurning, 3);
  });

  it('degenerate input does not throw', () => {
    expect(extractFeatures([]).length).toBe(0);
    expect(extractFeatures([{ x: 1, y: 1 }]).straightness).toBe(1);
    expect(extractFeatures([{ x: 1, y: 1 }, { x: 1, y: 1 }]).cornerCount).toBe(0);
  });
});

describe('extractFeatures — messy hand-drawn shapes', () => {
  // Each property must hold for many noisy, randomly rotated samples.
  const samples = (shape: SynthShape, count = 15, messiness = 0.6) => {
    const rng = createRng(1234);
    return Array.from({ length: count }, () => {
      const d = synthesize(shape, rng, { messiness });
      return extractFeatures(d.reduce((a, b) => (b.length > a.length ? b : a)));
    });
  };

  it('lines stay straight and cornerless', () => {
    for (const f of samples('spear')) {
      expect(f.straightness).toBeGreaterThan(0.95);
      expect(f.cornerCount).toBe(0);
      expect(f.curvatureSignChanges).toBeLessThanOrEqual(2);
    }
  });

  it('circles are closed and round', () => {
    for (const f of samples('shield')) {
      expect(f.isClosed).toBe(true);
      expect(f.circularity).toBeGreaterThan(0.7);
      expect(f.cornerCount).toBeLessThanOrEqual(1);
    }
  });

  it('triangles are closed with three corners', () => {
    for (const f of samples('arrowhead')) {
      expect(f.isClosed).toBe(true);
      expect(f.cornerCount).toBe(3);
    }
  });

  it('zigzags have alternating corners; waves have flips but no corners', () => {
    for (const f of samples('lightning')) {
      expect(f.cornerCount).toBeGreaterThanOrEqual(2);
      expect(f.alternatingCorners).toBeGreaterThanOrEqual(1);
    }
    for (const f of samples('whip')) {
      expect(f.cornerCount).toBeLessThanOrEqual(2);
      expect(f.curvatureSignChanges).toBeGreaterThanOrEqual(3);
    }
  });

  it('spirals wind at least twice and are never mistaken for closed loops', () => {
    for (const f of samples('whirlwind')) {
      expect(f.windings).toBeGreaterThan(1.8);
      expect(Math.abs(f.radialTrend)).toBeGreaterThan(0.75);
      expect(f.isClosed).toBe(false);
    }
  });
});

describe('extractDrawingFeatures', () => {
  it('summarises multi-stroke drawings and picks the longest stroke as primary', () => {
    const d = extractDrawingFeatures([
      line({ x: 0, y: 0 }, { x: 50, y: 0 }),
      circle(256, 256, 80),
    ]);
    expect(d.strokeCount).toBe(2);
    expect(d.primaryIndex).toBe(1);
    expect(d.totalLength).toBeCloseTo(50 + 2 * Math.PI * 80, -1);
  });
});
