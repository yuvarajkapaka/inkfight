/** Small, allocation-light vector and polyline helpers used across the pipeline. */
import type { BBox, Point, Polyline } from './types';

export const TAU = Math.PI * 2;

export const vec = (x: number, y: number): Point => ({ x, y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const norm = (a: Point): number => Math.hypot(a.x, a.y);
export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

/** Linear ramp: 0 at or below `lo`, 1 at or above `hi` (works for lo > hi too). */
export function ramp(v: number, lo: number, hi: number): number {
  if (lo === hi) return v >= hi ? 1 : 0;
  return clamp((v - lo) / (hi - lo));
}

/** Signed angle (radians, -π..π) turning from direction `a` to direction `b`. */
export function turnAngle(a: Point, b: Point): number {
  return Math.atan2(cross(a, b), dot(a, b));
}

export function pathLength(points: Polyline): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += dist(points[i - 1]!, points[i]!);
  return len;
}

export function boundingBox(points: Polyline): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function centroid(points: Polyline): Point {
  if (points.length === 0) return vec(0, 0);
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return vec(x / points.length, y / points.length);
}

/** Shoelace area of the polygon formed by closing the polyline (positive = clockwise in screen space). */
export function signedArea(points: Polyline): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export interface PrincipalAxes {
  readonly center: Point;
  /** Unit vector of the major axis. */
  readonly major: Point;
  /** Variance along the major / minor axis (eigenvalues of the covariance matrix). */
  readonly majorVariance: number;
  readonly minorVariance: number;
  readonly angle: number;
}

/** PCA of a point set: rotation-independent measure of how elongated a shape is. */
export function principalAxes(points: Polyline): PrincipalAxes {
  const c = centroid(points);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const n = Math.max(1, points.length);
  sxx /= n;
  syy /= n;
  sxy /= n;
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return {
    center: c,
    major: vec(Math.cos(angle), Math.sin(angle)),
    majorVariance: l1,
    minorVariance: l2,
    angle,
  };
}

/** Reflect `p` across the line through `origin` with unit direction `axis`. */
export function reflect(p: Point, origin: Point, axis: Point): Point {
  const d = sub(p, origin);
  const along = dot(d, axis);
  // p' = origin + 2·(d·a)a − d
  return vec(origin.x + 2 * along * axis.x - d.x, origin.y + 2 * along * axis.y - d.y);
}

/**
 * Do segments ab and cd intersect? Half-open on both segments (the start point
 * counts, the end point doesn't), so a crossing exactly at a shared polyline
 * vertex is counted once rather than twice or not at all. Parallel segments
 * never count.
 */
export function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const r = sub(b, a);
  const s = sub(d, c);
  const denom = cross(r, s);
  if (denom === 0) return false;
  const ac = sub(c, a);
  const t = cross(ac, s) / denom;
  const u = cross(ac, r) / denom;
  return t >= 0 && t < 1 && u >= 0 && u < 1;
}

/** Perpendicular distance from `p` to segment ab. */
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 === 0) return dist(p, a);
  const t = clamp(dot(sub(p, a), ab) / len2);
  return dist(p, lerp(a, b, t));
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

export function variance(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  let s = 0;
  for (const v of values) s += (v - m) * (v - m);
  return s / values.length;
}

/** Pearson correlation coefficient; 0 when either series is constant. */
export function correlation(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return 0;
  return sxy / Math.sqrt(sxx * syy);
}
