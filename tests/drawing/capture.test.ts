import { describe, expect, it } from 'vitest';
import { StrokeRecorder } from '../../src/drawing/capture';

function drawLine(rec: StrokeRecorder, x0: number, x1: number, y = 0, step = 5) {
  let t = 0;
  rec.begin({ x: x0, y, t });
  for (let x = x0 + step; x <= x1; x += step) rec.extend({ x, y, t: (t += 8) });
  return rec.end();
}

describe('StrokeRecorder', () => {
  it('records a stroke with timestamps and a default pressure for mice', () => {
    const rec = new StrokeRecorder();
    const stroke = drawLine(rec, 0, 100);
    expect(stroke).not.toBeNull();
    expect(stroke!.length).toBe(21);
    expect(stroke![1]!.t).toBe(8);
    expect(stroke!.every((p) => p.pressure === 0.5)).toBe(true);
    expect(rec.strokes).toHaveLength(1);
  });

  it('keeps stylus pressure when provided', () => {
    const rec = new StrokeRecorder();
    rec.begin({ x: 0, y: 0, t: 0, pressure: 0.9 });
    rec.extend({ x: 10, y: 0, t: 8, pressure: 0.2 });
    const stroke = rec.end()!;
    expect(stroke.map((p) => p.pressure)).toEqual([0.9, 0.2]);
  });

  it('drops samples closer than minDistance', () => {
    const rec = new StrokeRecorder({ minDistance: 3 });
    rec.begin({ x: 0, y: 0, t: 0 });
    expect(rec.extend({ x: 1, y: 0, t: 1 })).toBe(false);
    expect(rec.extend({ x: 4, y: 0, t: 2 })).toBe(true);
    expect(rec.current).toHaveLength(2);
  });

  it('discards taps that are too short', () => {
    const rec = new StrokeRecorder({ minStrokeLength: 10 });
    rec.begin({ x: 0, y: 0, t: 0 });
    rec.extend({ x: 5, y: 0, t: 8 });
    expect(rec.end()).toBeNull();
    expect(rec.strokes).toHaveLength(0);
    expect(rec.inkUsed).toBe(0);
  });

  it('tracks ink use and refunds it on undo and clear', () => {
    const rec = new StrokeRecorder();
    drawLine(rec, 0, 100);
    drawLine(rec, 0, 50, 20);
    expect(rec.inkUsed).toBeCloseTo(150);
    rec.undo();
    expect(rec.inkUsed).toBeCloseTo(100);
    rec.clear();
    expect(rec.inkUsed).toBe(0);
    expect(rec.strokes).toHaveLength(0);
  });

  it('stops growing a stroke exactly when the ink budget runs out', () => {
    const rec = new StrokeRecorder({ inkLimit: 42 });
    drawLine(rec, 0, 100);
    expect(rec.inkUsed).toBeCloseTo(42);
    expect(rec.inkRemaining).toBe(0);
    const last = rec.strokes[0]!.at(-1)!;
    expect(last.x).toBeCloseTo(42);
    // No ink left: a new stroke can't even start.
    rec.begin({ x: 0, y: 0, t: 0 });
    expect(rec.isDrawing).toBe(false);
  });

  it('cancel drops the in-progress stroke', () => {
    const rec = new StrokeRecorder();
    rec.begin({ x: 0, y: 0, t: 0 });
    rec.extend({ x: 50, y: 0, t: 8 });
    rec.cancel();
    expect(rec.isDrawing).toBe(false);
    expect(rec.inkUsed).toBe(0);
  });
});

describe('StrokeRecorder.load', () => {
  it('replaces the drawing and recomputes ink', () => {
    const rec = new StrokeRecorder();
    rec.load([
      [
        { x: 0, y: 0, t: 0, pressure: 0.5 },
        { x: 30, y: 40, t: 8, pressure: 0.5 },
      ],
      [{ x: 0, y: 0, t: 0, pressure: 0.5 }],
    ]);
    expect(rec.strokes).toHaveLength(1);
    expect(rec.inkUsed).toBeCloseTo(50);
  });
});
