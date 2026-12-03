/**
 * Stage 1 — Capture.
 *
 * `StrokeRecorder` turns a stream of pointer samples into strokes. It is
 * deliberately DOM-free: the UI layer converts PointerEvents (including
 * coalesced events and stylus pressure) into `PointerSample`s and feeds them
 * in. The AI and the test-suite drive the same class with synthetic samples.
 */
import { dist } from './geometry';
import type { Drawing, Stroke, TimedPoint } from './types';

export interface PointerSample {
  readonly x: number;
  readonly y: number;
  /** Timestamp in ms (PointerEvent.timeStamp or a fake clock). */
  readonly t: number;
  /** 0..1. Mice report 0.5 while pressed; 0 is treated as "unknown". */
  readonly pressure?: number;
}

export interface StrokeRecorderOptions {
  /** Samples closer than this (canvas units) to the previous one are dropped. */
  readonly minDistance?: number;
  /** Strokes shorter than this on pen-up are discarded as accidental taps. */
  readonly minStrokeLength?: number;
  /**
   * Optional ink limit: total path length allowed across all strokes.
   * When the budget runs dry the current stroke simply stops growing.
   */
  readonly inkLimit?: number;
}

const DEFAULT_PRESSURE = 0.5;

export class StrokeRecorder {
  private readonly minDistance: number;
  private readonly minStrokeLength: number;
  private readonly inkLimit: number;
  private readonly done: Stroke[] = [];
  private active: TimedPoint[] | null = null;
  private activeLength = 0;
  private committedLength = 0;

  constructor(options: StrokeRecorderOptions = {}) {
    this.minDistance = options.minDistance ?? 1.5;
    this.minStrokeLength = options.minStrokeLength ?? 4;
    this.inkLimit = options.inkLimit ?? Infinity;
  }

  /** Completed strokes, oldest first. */
  get strokes(): Drawing {
    return this.done;
  }

  /** The stroke currently being drawn, or null when the pen is up. */
  get current(): Stroke | null {
    return this.active;
  }

  get isDrawing(): boolean {
    return this.active !== null;
  }

  /** Ink used by committed strokes plus the in-progress one. */
  get inkUsed(): number {
    return this.committedLength + this.activeLength;
  }

  get inkRemaining(): number {
    return Math.max(0, this.inkLimit - this.inkUsed);
  }

  begin(sample: PointerSample): void {
    if (this.inkRemaining <= 0) return;
    this.active = [toTimedPoint(sample)];
    this.activeLength = 0;
  }

  /** Returns true if the sample was recorded. */
  extend(sample: PointerSample): boolean {
    const stroke = this.active;
    if (!stroke) return false;
    const last = stroke[stroke.length - 1]!;
    let point = toTimedPoint(sample);
    let step = dist(last, point);
    if (step < this.minDistance) return false;

    const remaining = this.inkRemaining;
    if (remaining <= 0) return false;
    if (step > remaining) {
      // Clip the final segment so the budget is used exactly.
      const f = remaining / step;
      point = { ...point, x: last.x + (point.x - last.x) * f, y: last.y + (point.y - last.y) * f };
      step = remaining;
    }
    stroke.push(point);
    this.activeLength += step;
    return true;
  }

  /** Finish the current stroke. Returns it, or null if it was too short to keep. */
  end(): Stroke | null {
    const stroke = this.active;
    const length = this.activeLength;
    this.active = null;
    this.activeLength = 0;
    if (!stroke || stroke.length < 2 || length < this.minStrokeLength) return null;
    this.done.push(stroke);
    this.committedLength += length;
    return stroke;
  }

  /** Abort the in-progress stroke without keeping it (e.g. pointercancel). */
  cancel(): void {
    this.active = null;
    this.activeLength = 0;
  }

  /** Remove the most recent stroke and refund its ink. */
  undo(): Stroke | undefined {
    const stroke = this.done.pop();
    if (stroke) this.committedLength = sumLength(this.done);
    return stroke;
  }

  /** Replace everything with the given strokes (examples, AI drawings, replays). */
  load(drawing: Drawing): void {
    this.clear();
    for (const stroke of drawing) {
      if (stroke.length < 2) continue;
      this.done.push(stroke.slice());
    }
    this.committedLength = sumLength(this.done);
  }

  clear(): void {
    this.done.length = 0;
    this.committedLength = 0;
    this.cancel();
  }
}

function toTimedPoint(s: PointerSample): TimedPoint {
  const pressure = s.pressure && s.pressure > 0 ? Math.min(1, s.pressure) : DEFAULT_PRESSURE;
  return { x: s.x, y: s.y, t: s.t, pressure };
}

function sumLength(strokes: Drawing): number {
  let total = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) total += dist(s[i - 1]!, s[i]!);
  }
  return total;
}
