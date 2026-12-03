/** Arc-length helpers for cutting strokes into handles, links and heads. */
import { dist, lerp, vec } from '../drawing/geometry';
import type { Point } from '../drawing/types';

/** Distance along the path at each vertex. */
export function cumulativeLengths(points: readonly Point[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push(out[i - 1]! + dist(points[i - 1]!, points[i]!));
  return out;
}

/** The point at distance `s` along the path (clamped to its ends). */
export function pointAtLength(points: readonly Point[], s: number, cum = cumulativeLengths(points)): Point {
  if (points.length === 0) return vec(0, 0);
  if (s <= 0) return points[0]!;
  const total = cum[cum.length - 1]!;
  if (s >= total) return points[points.length - 1]!;
  let i = 1;
  while (cum[i]! < s) i++;
  const seg = cum[i]! - cum[i - 1]!;
  return lerp(points[i - 1]!, points[i]!, seg > 0 ? (s - cum[i - 1]!) / seg : 0);
}

/** The part of the path between distances `from` and `to`, with interpolated ends. */
export function sliceByLength(points: readonly Point[], from: number, to: number): Point[] {
  const cum = cumulativeLengths(points);
  const out = [pointAtLength(points, from, cum)];
  for (let i = 0; i < points.length; i++) if (cum[i]! > from && cum[i]! < to) out.push(points[i]!);
  out.push(pointAtLength(points, to, cum));
  return out;
}
