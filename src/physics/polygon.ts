/**
 * Polygon helpers for building physics bodies: thick line segments, convex
 * hulls, convex decomposition (poly-decomp), and exact mass properties.
 *
 * Pure functions on plain points, so they're unit-tested without Matter.
 * Orientation convention: positive shoelace area, which is what Matter calls
 * "clockwise" in its y-down screen space.
 */
import decomp from 'poly-decomp';
import { cross, dist, signedArea, sub, vec } from '../drawing/geometry';
import type { Point } from '../drawing/types';

export type Polygon = Point[];

/** Reverse in place if needed so the signed area is positive. */
export function orientPositive(poly: Polygon): Polygon {
  return signedArea(poly) < 0 ? poly.reverse() : poly;
}

/**
 * Rectangle covering segment a→b with the given thickness. `extendA` and
 * `extendB` lengthen it past each end, so consecutive segments overlap at
 * bends instead of leaving notches.
 */
export function thickSegment(a: Point, b: Point, thickness: number, extendA = 0, extendB = 0): Polygon {
  const len = dist(a, b) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const nx = (-uy * thickness) / 2;
  const ny = (ux * thickness) / 2;
  const a2 = vec(a.x - ux * extendA, a.y - uy * extendA);
  const b2 = vec(b.x + ux * extendB, b.y + uy * extendB);
  return orientPositive([
    vec(a2.x + nx, a2.y + ny),
    vec(b2.x + nx, b2.y + ny),
    vec(b2.x - nx, b2.y - ny),
    vec(a2.x - nx, a2.y - ny),
  ]);
}

/** Andrew's monotone-chain convex hull, positively oriented. */
export function convexHull(points: readonly Point[]): Polygon {
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  if (pts.length < 3) return pts;
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1]!, lower[lower.length - 2]!), sub(p, lower[lower.length - 2]!)) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1]!, upper[upper.length - 2]!), sub(p, upper[upper.length - 2]!)) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return orientPositive(lower.concat(upper));
}

export function isConvex(poly: readonly Point[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    const c = poly[(i + 2) % n]!;
    const z = cross(sub(b, a), sub(c, b));
    if (Math.abs(z) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(z);
    else if (Math.sign(z) !== sign) return false;
  }
  return sign !== 0;
}

/**
 * Split a simple polygon into convex pieces. Falls back to the convex hull
 * when the outline crosses itself (a wobbly hand-drawn loop often does),
 * because a slightly-too-full solid beats a missing one.
 */
export function decomposeConvex(outline: readonly Point[], minPieceArea = 1): Polygon[] {
  const poly: Array<[number, number]> = outline.map((p) => [p.x, p.y]);
  decomp.removeDuplicatePoints(poly, 0.01);
  decomp.removeCollinearPoints(poly, 0.02);
  if (poly.length < 3) return [];

  const asPoints = (q: Array<[number, number]>) => orientPositive(q.map(([x, y]) => vec(x, y)));
  if (!decomp.isSimple(poly)) return [convexHull(outline)];

  decomp.makeCCW(poly);
  const whole = asPoints(poly);
  if (isConvex(whole)) return [whole];

  const pieces = decomp
    .quickDecomp(poly)
    .map(asPoints)
    .filter((p) => p.length >= 3 && Math.abs(signedArea(p)) >= minPieceArea);
  return pieces.length > 0 ? pieces : [convexHull(outline)];
}

export interface MassProperties {
  readonly mass: number;
  readonly area: number;
  /** Centre of mass. */
  readonly centre: Point;
  /** Moment of inertia about the centre of mass. */
  readonly inertia: number;
}

/** Mass properties of a uniform-density polygon. */
export function polygonMass(poly: readonly Point[], density: number): MassProperties {
  // Shoelace sums for area, first and second moments about the origin.
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  let j = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const c = p.x * q.y - q.x * p.y;
    a2 += c;
    cx += (p.x + q.x) * c;
    cy += (p.y + q.y) * c;
    j += c * (p.x * p.x + p.x * q.x + q.x * q.x + p.y * p.y + p.y * q.y + q.y * q.y);
  }
  const area = Math.abs(a2) / 2;
  if (area < 1e-9) return { mass: 0, area: 0, centre: poly[0] ?? vec(0, 0), inertia: 0 };
  const centre = vec(cx / (3 * a2), cy / (3 * a2));
  const mass = density * area;
  const inertiaOrigin = (density * Math.abs(j)) / 12;
  return { mass, area, centre, inertia: inertiaOrigin - mass * (centre.x ** 2 + centre.y ** 2) };
}

/** Combine pieces into one rigid body (parallel-axis theorem). */
export function combineMass(pieces: readonly MassProperties[]): MassProperties {
  let mass = 0;
  let area = 0;
  let x = 0;
  let y = 0;
  for (const p of pieces) {
    mass += p.mass;
    area += p.area;
    x += p.centre.x * p.mass;
    y += p.centre.y * p.mass;
  }
  if (mass === 0) return { mass: 0, area, centre: vec(0, 0), inertia: 0 };
  const centre = vec(x / mass, y / mass);
  let inertia = 0;
  for (const p of pieces) inertia += p.inertia + p.mass * ((p.centre.x - centre.x) ** 2 + (p.centre.y - centre.y) ** 2);
  return { mass, area, centre, inertia };
}

/** Moment of inertia about an arbitrary point. */
export function inertiaAbout(m: MassProperties, point: Point): number {
  return m.inertia + m.mass * ((m.centre.x - point.x) ** 2 + (m.centre.y - point.y) ** 2);
}
