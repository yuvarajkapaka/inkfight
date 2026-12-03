/**
 * Stage 2 — Clean up.
 *
 * Raw pointer data is uneven: fast flicks leave big gaps, slow drags pile up
 * near-duplicate points, and hands wobble. These helpers normalise a stroke
 * so feature extraction measures the *shape*, not the drawing speed.
 *
 *   dedupe → resample (even spacing) → moving-average smooth → RDP simplify
 */
import { dist, lerp, pathLength, pointSegmentDistance } from './geometry';
import type { Point, Polyline } from './types';

/** Drop consecutive points closer than `minDistance` (the last point is always kept). */
export function dedupe(points: Polyline, minDistance = 0.5): Point[] {
  if (points.length === 0) return [];
  const out: Point[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (dist(out[out.length - 1]!, p) >= minDistance) out.push(p);
  }
  const last = points[points.length - 1]!;
  if (out.length > 1 && out[out.length - 1] !== last) out[out.length - 1] = last;
  else if (out.length === 1 && points.length > 1 && dist(out[0]!, last) > 0) out.push(last);
  return out;
}

/**
 * Resample to exactly `n` points evenly spaced along the path
 * (the classic $1-recognizer resampling step).
 */
export function resampleCount(points: Polyline, n: number): Point[] {
  if (points.length === 0 || n <= 0) return [];
  if (points.length === 1 || n === 1) return Array.from({ length: n }, () => points[0]!);
  const total = pathLength(points);
  if (total === 0) return Array.from({ length: n }, () => points[0]!);
  return resampleAtInterval(points, total / (n - 1), n);
}

/** Resample so consecutive points are `spacing` apart (last point always included). */
export function resampleBySpacing(points: Polyline, spacing: number): Point[] {
  if (points.length < 2 || spacing <= 0) return points.slice();
  const total = pathLength(points);
  const n = Math.max(2, Math.round(total / spacing) + 1);
  return resampleCount(points, n);
}

function resampleAtInterval(points: Polyline, interval: number, n: number): Point[] {
  const out: Point[] = [points[0]!];
  let carried = 0;
  let prev = points[0]!;
  for (let i = 1; i < points.length && out.length < n; i++) {
    const curr = points[i]!;
    let seg = dist(prev, curr);
    while (carried + seg >= interval && out.length < n) {
      const t = (interval - carried) / seg;
      const q = lerp(prev, curr, t);
      out.push(q);
      prev = q;
      seg = dist(prev, curr);
      carried = 0;
    }
    carried += seg;
    prev = curr;
  }
  // Floating-point drift can leave us one short; pad with the true endpoint.
  while (out.length < n) out.push(points[points.length - 1]!);
  out[out.length - 1] = points[points.length - 1]!;
  return out;
}

/**
 * Centred moving average with the given radius. Endpoints are pinned so the
 * stroke keeps its true length and grip point. For closed shapes pass
 * `closed = true` to wrap the window around.
 */
export function movingAverage(points: Polyline, radius = 1, closed = false): Point[] {
  const n = points.length;
  if (n < 3 || radius <= 0) return points.slice();
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(points[i]!);
      continue;
    }
    let x = 0;
    let y = 0;
    let count = 0;
    for (let k = -radius; k <= radius; k++) {
      let j = i + k;
      if (closed) j = (j + n) % n;
      else if (j < 0 || j >= n) continue;
      x += points[j]!.x;
      y += points[j]!.y;
      count++;
    }
    out.push({ x: x / count, y: y / count });
  }
  return out;
}

/**
 * Ramer–Douglas–Peucker simplification: keeps only the points that deviate
 * more than `epsilon` from the straight line between kept neighbours.
 * Iterative (explicit stack) so long strokes can't blow the call stack.
 */
export function rdp(points: Polyline, epsilon: number): Point[] {
  const n = points.length;
  if (n < 3) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxD = -1;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = pointSegmentDistance(points[i]!, points[start]!, points[end]!);
      if (d > maxD) {
        maxD = d;
        index = i;
      }
    }
    if (index !== -1 && maxD > epsilon) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const out: Point[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]!);
  return out;
}

export interface CleanStrokeOptions {
  /** Target spacing between resampled points (canvas units). */
  readonly spacing?: number;
  /** Moving-average radius in points. */
  readonly smoothRadius?: number;
  /** RDP tolerance as a fraction of the stroke's bounding-box diagonal. */
  readonly simplifyTolerance?: number;
}

export interface CleanStroke {
  /** Evenly spaced, smoothed points: the canonical shape of the stroke. */
  readonly points: Point[];
  /** RDP-simplified outline: few vertices, used to build physics bodies. */
  readonly simplified: Point[];
  readonly length: number;
}

/** The full clean-up pipeline for a single stroke. */
export function cleanStroke(raw: Polyline, options: CleanStrokeOptions = {}): CleanStroke {
  const spacing = options.spacing ?? 4;
  const smoothRadius = options.smoothRadius ?? 1;
  const tolerance = options.simplifyTolerance ?? 0.02;

  const unique = dedupe(raw, 0.5);
  const even = resampleBySpacing(unique, spacing);
  const smooth = movingAverage(even, smoothRadius);
  const length = pathLength(smooth);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of smooth) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const diagonal = smooth.length > 0 ? Math.hypot(maxX - minX, maxY - minY) : 0;
  const simplified = rdp(smooth, Math.max(1, diagonal * tolerance));
  return { points: smooth, simplified, length };
}
