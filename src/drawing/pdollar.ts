/**
 * $P point-cloud gesture recognizer.
 *
 * Implemented from: Vatavu, Anthony & Wobbrock, "Gestures as Point Clouds:
 * A $P Recognizer for User Interface Prototypes", ICMI 2012.
 *
 * A gesture is treated as an unordered cloud of points, so stroke order,
 * stroke direction and the number of strokes don't matter (a mace drawn
 * ball-first matches one drawn stick-first). Matching is a greedy
 * approximation of the optimal point-to-point assignment.
 *
 * One addition to the published algorithm: clouds are rotated so their
 * principal axis is horizontal (as $1 does with its "indicative angle"), and
 * the candidate is matched both as-is and turned 180°. That makes recognition
 * rotation-invariant, which matters here because a weapon can be drawn at any
 * angle.
 */
import { principalAxes } from './geometry';
import type { Point, Polyline } from './types';

export const PDOLLAR_POINTS = 32;

export interface CloudPoint extends Point {
  /** Stroke index: resampling never bridges two strokes. */
  readonly id: number;
}

export type PointCloud = readonly CloudPoint[];

export interface Template<Label extends string = string> {
  readonly label: Label;
  readonly cloud: PointCloud;
}

/** Resample, rotate to the principal axis, scale to the unit box and centre a multi-stroke gesture. */
export function normalizeCloud(strokes: readonly Polyline[], n = PDOLLAR_POINTS): CloudPoint[] {
  const points: CloudPoint[] = [];
  strokes.forEach((stroke, id) => {
    for (const p of stroke) points.push({ x: p.x, y: p.y, id });
  });
  if (points.length === 0) return [];
  const resampled = resample(points, n);
  const rotated = rotateToPrincipalAxis(resampled);
  return translateToOrigin(scaleToUnit(rotated));
}

export function rotateCloud(cloud: PointCloud, angle: number): CloudPoint[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return cloud.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c, id: p.id }));
}

/**
 * Distance between a (normalised) candidate and a template: the best of the
 * greedy cloud match in both directions, starting from several points.
 */
export function greedyCloudMatch(candidate: PointCloud, template: PointCloud): number {
  const n = Math.min(candidate.length, template.length);
  if (n === 0) return Infinity;
  const epsilon = 0.5;
  const step = Math.max(1, Math.floor(Math.pow(n, 1 - epsilon)));
  let min = Infinity;
  for (let i = 0; i < n; i += step) {
    const d1 = cloudDistance(candidate, template, i, n, min);
    const d2 = cloudDistance(template, candidate, i, n, min);
    min = Math.min(min, d1, d2);
  }
  return min;
}

/**
 * Best distance per label, matching the candidate as drawn and rotated by
 * 180° (principal-axis alignment can't tell the two directions apart).
 */
export function matchAll<Label extends string>(
  candidate: PointCloud,
  templates: readonly Template<Label>[],
): Map<Label, number> {
  const flipped = rotateCloud(candidate, Math.PI);
  const best = new Map<Label, number>();
  for (const t of templates) {
    const d = Math.min(greedyCloudMatch(candidate, t.cloud), greedyCloudMatch(flipped, t.cloud));
    if (d < (best.get(t.label) ?? Infinity)) best.set(t.label, d);
  }
  return best;
}

// ---------------------------------------------------------------------------

function cloudDistance(a: PointCloud, b: PointCloud, start: number, n: number, bail: number): number {
  const matched = new Uint8Array(n);
  let sum = 0;
  let i = start;
  do {
    let index = -1;
    let min = Infinity;
    const p = a[i]!;
    for (let j = 0; j < n; j++) {
      if (matched[j]) continue;
      const q = b[j]!;
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (d < min) {
        min = d;
        index = j;
      }
    }
    matched[index] = 1;
    // Earlier matches had more choice, so they're trusted more (weights n…1)/n.
    const weight = 1 - ((i - start + n) % n) / n;
    sum += weight * Math.sqrt(min);
    // Early abandoning: this start can no longer beat the best so far.
    if (sum >= bail) return sum;
    i = (i + 1) % n;
  } while (i !== start);
  return sum;
}

function resample(points: readonly CloudPoint[], n: number): CloudPoint[] {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.id === points[i - 1]!.id) total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  if (total === 0) return Array.from({ length: n }, () => points[0]!);
  const interval = total / (n - 1);
  const src = points.slice();
  const out: CloudPoint[] = [src[0]!];
  let carried = 0;
  for (let i = 1; i < src.length; i++) {
    const prev = src[i - 1]!;
    const curr = src[i]!;
    if (prev.id !== curr.id) continue;
    const d = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (carried + d >= interval && d > 0) {
      const t = (interval - carried) / d;
      const q: CloudPoint = { x: prev.x + t * (curr.x - prev.x), y: prev.y + t * (curr.y - prev.y), id: curr.id };
      out.push(q);
      src.splice(i, 0, q); // q becomes the next "prev"
      carried = 0;
    } else {
      carried += d;
    }
  }
  while (out.length < n) out.push(src[src.length - 1]!);
  return out.slice(0, n);
}

function rotateToPrincipalAxis(points: readonly CloudPoint[]): CloudPoint[] {
  const pca = principalAxes(points);
  const c = Math.cos(-pca.angle);
  const s = Math.sin(-pca.angle);
  return points.map((p) => {
    const dx = p.x - pca.center.x;
    const dy = p.y - pca.center.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c, id: p.id };
  });
}

function scaleToUnit(points: readonly CloudPoint[]): CloudPoint[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const size = Math.max(maxX - minX, maxY - minY) || 1;
  return points.map((p) => ({ x: (p.x - minX) / size, y: (p.y - minY) / size, id: p.id }));
}

function translateToOrigin(points: readonly CloudPoint[]): CloudPoint[] {
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  return points.map((p) => ({ x: p.x - cx, y: p.y - cy, id: p.id }));
}
