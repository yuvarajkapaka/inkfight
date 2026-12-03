/**
 * Stage 3 — Feature extraction.
 *
 * Turns a polyline into a geometric fingerprint. The classifier never looks
 * at raw points; it only reasons about these numbers. Every function here is
 * pure and deterministic.
 *
 * Shape-dependent measures (curvature, corners, symmetry…) are computed on a
 * copy resampled to FEATURE_SAMPLES evenly spaced points, so they don't depend
 * on drawing speed or size. Size measures (length, bbox) stay in canvas units.
 */
import { dedupe, movingAverage, resampleCount } from './cleanup';
import {
  TAU,
  boundingBox,
  centroid,
  correlation,
  dist,
  mean,
  pathLength,
  principalAxes,
  ramp,
  reflect,
  segmentsIntersect,
  signedArea,
  sub,
  turnAngle,
  variance,
} from './geometry';
import type { BBox, Point, Polyline } from './types';

export const FEATURE_SAMPLES = 128;
/** Turning (degrees) within the narrow window above which a vertex may be a corner. */
export const CORNER_ANGLE_DEG = 40;
/** Narrow and wide windows (samples on each side) used to judge corner sharpness. */
const CORNER_WINDOW = 3;
const CONTEXT_WINDOW = 8;
/**
 * A corner's turning must be concentrated: narrow-window turning divided by
 * wide-window turning. Sharp corners ≈ 1; smooth curves (circles, wave crests) ≈ 0.4–0.5.
 */
const CORNER_CONCENTRATION = 0.7;
/** A run of same-direction bending must turn at least this much (degrees) to count as a lobe. */
const MIN_LOBE_DEG = 30;

export interface Corner {
  /** Position along the stroke, 0 (start) … 1 (end). */
  readonly t: number;
  /** Signed turning angle at the corner, radians (sign = turn direction). */
  readonly angle: number;
  readonly point: Point;
}

export interface Loop {
  /** Arc-length fractions where the loop starts and ends. */
  readonly start: number;
  readonly end: number;
}

/** A loop at one end of the stroke with a "stem" leading away: the single-stroke mace pattern. */
export interface EndLoop {
  readonly at: 'start' | 'end';
  /** Fraction of the stroke inside the loop. */
  readonly loopFraction: number;
  /** Straightness of the remaining stem (1 = perfectly straight). */
  readonly stemStraightness: number;
  /** Length of the stem in canvas units. */
  readonly stemLength: number;
  /** Arc-length fraction (0 … 1) where the stem meets the loop. */
  readonly junction: number;
}

export interface StrokeFeatures {
  readonly pointCount: number;
  /** Total path length (canvas units). */
  readonly length: number;
  readonly bbox: BBox;
  readonly diagonal: number;
  /** Bounding-box long side / short side (≥ 1). Depends on rotation. */
  readonly aspectRatio: number;
  /** √(major/minor PCA variance) (≥ 1). Rotation-independent elongation. */
  readonly elongation: number;
  /** Direction of the major axis, radians. */
  readonly principalAngle: number;

  /** Smallest distance between the stroke's start and its tail (or end and its head). */
  readonly closureGap: number;
  /** closureGap / length. Small = closed. */
  readonly closureRatio: number;
  /** Fuzzy closedness 0..1. */
  readonly closedness: number;
  readonly isClosed: boolean;
  /** Arc-length span of the closed loop, overshoot trimmed (meaningful when closed). */
  readonly closedSpan: Loop;

  readonly cornerCount: number;
  readonly corners: readonly Corner[];
  /** Consecutive corner pairs that turn in opposite directions (zigzags score high). */
  readonly alternatingCorners: number;

  /** Σ|turning| in radians. A circle ≈ 2π, a straight line ≈ 0. */
  readonly totalTurning: number;
  /** Σ turning (signed). */
  readonly signedTurning: number;
  /** |signedTurning| / 2π: how many times the stroke winds around. */
  readonly windings: number;
  /** Variance of per-sample turning: smooth curves are low, jagged ones high. */
  readonly curvatureVariance: number;
  /**
   * How often the curve flips between bending left and right (waves, zigzags).
   * Counted between "lobes" (runs turning ≥ 30°), so hand tremor on a
   * straight line doesn't register.
   */
  readonly curvatureSignChanges: number;

  /** Endpoint distance / path length. 1 = straight line. */
  readonly straightness: number;
  /** Mirror symmetry about the best principal axis, 0..1. */
  readonly symmetry: number;

  readonly selfIntersections: number;
  readonly loops: readonly Loop[];
  readonly endLoop: EndLoop | null;

  /** Area enclosed by the (closed) outline, canvas units². */
  readonly area: number;
  /** 4πA / P², 1 for a perfect circle. */
  readonly circularity: number;
  /** Area / minimum-area bounding rectangle. Rectangles ≈ 1, circles ≈ 0.79, triangles ≈ 0.5. */
  readonly fillRatio: number;
  /** Std/mean of distance to centroid. Circles are ~0. */
  readonly radialDeviation: number;
  /** Correlation between progress along the stroke and distance from centroid (spirals ≈ ±1). */
  readonly radialTrend: number;

  readonly centroid: Point;
  readonly start: Point;
  readonly end: Point;
}

/** Extract the geometric fingerprint of one stroke. */
export function extractFeatures(input: Polyline): StrokeFeatures {
  const raw = dedupe(input, 0.5);
  const length = pathLength(raw);
  if (raw.length < 2 || length < 1) return degenerateFeatures(raw);

  const bbox = boundingBox(raw);
  const diagonal = Math.hypot(bbox.width, bbox.height);
  const pts = movingAverage(resampleCount(raw, FEATURE_SAMPLES), 1);
  const n = pts.length;
  const first = raw[0]!;
  const last = raw[raw.length - 1]!;

  // --- Closure (tolerant to overshoot: the pen may cross back over the start) --
  const intersections = findSelfIntersections(pts);
  const closure = findClosure(pts, intersections);
  const closureGap = closure.gap;
  // Gap relative to both path length and shape size, so long spirals whose
  // ends happen to be near each other don't count as closed.
  const closureRatio = Math.max(closureGap / length, (0.7 * closureGap) / Math.max(diagonal, 1));
  // Candidate loop with overshoot trimmed. Its winding number tells a single
  // loop (1) from a spiral (2+) or a zigzag / "C" (0).
  const { loop: candidate, span: loopSpan } = trimToLoop(pts, closure);
  const loopTurns = Math.abs(sumOf(turningAngles(candidate, 1, true))) / TAU;
  const oneTurn = ramp(loopTurns, 0.5, 0.7) * (1 - ramp(loopTurns, 1.4, 1.6));
  const closedness = (closure.gap === 0 ? 1 : 1 - ramp(closureRatio, 0.1, 0.22)) * oneTurn;
  const isClosed = closedness >= 0.5;

  // For closed strokes, analyse the loop only and wrap around.
  const outline = isClosed ? candidate : pts;
  const cyclic = isClosed;

  // --- Turning / curvature ----------------------------------------------------
  const turning = turningAngles(outline, 1, cyclic);
  const totalTurning = turning.reduce((s, a) => s + Math.abs(a), 0);
  const signedTurning = sumOf(turning);
  const windowed = turningAngles(outline, CORNER_WINDOW, cyclic);
  const context = turningAngles(outline, CONTEXT_WINDOW, cyclic);
  const corners = detectCorners(outline, windowed, context, cyclic);

  // --- Shape ------------------------------------------------------------------
  const pca = principalAxes(pts);
  const elongation = Math.min(100, Math.sqrt(pca.majorVariance / Math.max(pca.minorVariance, 1e-6)));
  const shortSide = Math.min(bbox.width, bbox.height);
  const aspectRatio = Math.min(100, Math.max(bbox.width, bbox.height) / Math.max(shortSide, 1e-6));

  const enclosed = isClosed ? outline : pts;
  const area = Math.abs(signedArea(enclosed));
  const perimeter = pathLength(enclosed) + dist(enclosed[0]!, enclosed[enclosed.length - 1]!);
  const circularity = perimeter > 0 ? Math.min(1, (4 * Math.PI * area) / (perimeter * perimeter)) : 0;
  const rectArea = minAreaRectArea(enclosed);
  const fillRatio = rectArea > 0 ? Math.min(1, area / rectArea) : 0;

  const c = centroid(enclosed);
  const radii = enclosed.map((p) => dist(p, c));
  const meanRadius = mean(radii);
  const radialDeviation = meanRadius > 0 ? Math.sqrt(variance(radii)) / meanRadius : 0;
  const fullCenter = centroid(pts);
  const radialTrend = correlation(
    pts.map((_, i) => i),
    pts.map((p) => dist(p, fullCenter)),
  );

  return {
    pointCount: input.length,
    length,
    bbox,
    diagonal,
    aspectRatio,
    elongation,
    principalAngle: pca.angle,
    closureGap,
    closureRatio,
    closedness,
    isClosed,
    closedSpan: loopSpan,
    cornerCount: corners.length,
    corners,
    alternatingCorners: countAlternations(corners),
    totalTurning,
    signedTurning,
    windings: Math.abs(signedTurning) / TAU,
    curvatureVariance: variance(turning),
    curvatureSignChanges: countLobeFlips(turning, (MIN_LOBE_DEG * Math.PI) / 180),
    straightness: Math.min(1, dist(first, last) / length),
    symmetry: symmetryScore(enclosed),
    selfIntersections: intersections.length,
    loops: intersections.map(([i, j]) => ({ start: i / (n - 1), end: (j + 1) / (n - 1) })),
    endLoop: isClosed ? null : findEndLoop(pts, intersections),
    area,
    circularity,
    fillRatio,
    radialDeviation,
    radialTrend,
    centroid: c,
    start: first,
    end: last,
  };
}

export interface DrawingFeatures {
  readonly strokeCount: number;
  readonly totalLength: number;
  readonly bbox: BBox;
  readonly diagonal: number;
  /** Per-stroke features, in drawing order. */
  readonly strokes: readonly StrokeFeatures[];
  /** Index of the longest stroke: the one that defines the item's main shape. */
  readonly primaryIndex: number;
}

/** Features for a multi-stroke item. */
export function extractDrawingFeatures(drawing: readonly Polyline[]): DrawingFeatures {
  const strokes = drawing.filter((s) => s.length > 1).map(extractFeatures);
  const all = drawing.flat();
  const bbox = boundingBox(all);
  let primaryIndex = 0;
  strokes.forEach((s, i) => {
    if (s.length > strokes[primaryIndex]!.length) primaryIndex = i;
  });
  return {
    strokeCount: strokes.length,
    totalLength: strokes.reduce((sum, s) => sum + s.length, 0),
    bbox,
    diagonal: Math.hypot(bbox.width, bbox.height),
    strokes,
    primaryIndex,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Signed turning angle at each vertex, measured between the chords
 * (p[i-k] → p[i]) and (p[i] → p[i+k]). For open strokes the first and last
 * k vertices are skipped (their entries are 0).
 */
export function turningAngles(points: Polyline, k: number, cyclic: boolean): number[] {
  const n = points.length;
  const out = new Array<number>(n).fill(0);
  if (n < 3) return out;
  for (let i = 0; i < n; i++) {
    let a: number;
    let b: number;
    if (cyclic) {
      a = (((i - k) % n) + n) % n;
      b = (i + k) % n;
    } else {
      if (i - k < 0 || i + k >= n) continue;
      a = i - k;
      b = i + k;
    }
    const v1 = sub(points[i]!, points[a]!);
    const v2 = sub(points[b]!, points[i]!);
    if ((v1.x === 0 && v1.y === 0) || (v2.x === 0 && v2.y === 0)) continue;
    out[i] = turnAngle(v1, v2);
  }
  return out;
}

const sumOf = (values: readonly number[]) => values.reduce((s, v) => s + v, 0);

/**
 * Corners are local maxima of narrow-window turning that are sharp enough and
 * concentrated (most of the local turning happens right at the vertex).
 */
function detectCorners(
  points: Polyline,
  windowed: readonly number[],
  context: readonly number[],
  cyclic: boolean,
): Corner[] {
  const n = windowed.length;
  const threshold = (CORNER_ANGLE_DEG * Math.PI) / 180;
  const reach = CORNER_WINDOW + 1;
  const corners: Corner[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.abs(windowed[i]!);
    if (a < threshold) continue;
    const wide = Math.abs(context[i]!);
    // Near the ends of open strokes the wide window doesn't exist (0): trust the narrow one.
    if (wide > 0 && a / wide < CORNER_CONCENTRATION) continue;
    let isPeak = true;
    for (let d = -reach; d <= reach && isPeak; d++) {
      if (d === 0) continue;
      let j = i + d;
      if (cyclic) j = (j + n) % n;
      else if (j < 0 || j >= n) continue;
      const b = Math.abs(windowed[j]!);
      // Strict on one side so plateaus produce exactly one corner.
      if (d < 0 ? b >= a : b > a) isPeak = false;
    }
    if (isPeak) corners.push({ t: i / Math.max(1, n - 1), angle: windowed[i]!, point: points[i]! });
  }
  return corners;
}

function countAlternations(corners: readonly Corner[]): number {
  let count = 0;
  for (let i = 1; i < corners.length; i++) {
    if (Math.sign(corners[i]!.angle) !== Math.sign(corners[i - 1]!.angle)) count++;
  }
  return count;
}

/**
 * Split the turning sequence into runs of the same sign, keep the runs that
 * turn at least `minLobe` in total, and count direction flips between them.
 */
function countLobeFlips(turning: readonly number[], minLobe: number): number {
  const lobes: number[] = [];
  let runSign = 0;
  let runSum = 0;
  const flush = () => {
    if (Math.abs(runSum) >= minLobe) lobes.push(Math.sign(runSum));
  };
  for (const v of turning) {
    const s = Math.sign(v);
    if (s === 0) continue;
    if (s !== runSign) {
      flush();
      runSign = s;
      runSum = 0;
    }
    runSum += v;
  }
  flush();
  let flips = 0;
  for (let i = 1; i < lobes.length; i++) if (lobes[i] !== lobes[i - 1]) flips++;
  return flips;
}

/** Area of the smallest enclosing rectangle, searched over 3° rotation steps. */
function minAreaRectArea(points: Polyline): number {
  let best = Infinity;
  for (let deg = 0; deg < 90; deg += 3) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of points) {
      const u = p.x * c + p.y * s;
      const v = -p.x * s + p.y * c;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    best = Math.min(best, (maxU - minU) * (maxV - minV));
  }
  return Number.isFinite(best) ? best : 0;
}

interface Closure {
  readonly gap: number;
  /** Index range (into the resampled points) of the closed loop. */
  readonly from: number;
  readonly to: number;
}

/**
 * How close does the stroke come to closing on itself? Either the endpoints
 * meet, or the pen overshoots and the stroke's tail crosses its head (a circle
 * drawn past its starting point). In the overshoot case the loop runs between
 * the two crossing segments.
 */
function findClosure(pts: Polyline, intersections: ReadonlyArray<[number, number]>): Closure {
  const n = pts.length;
  let best: Closure = { gap: dist(pts[0]!, pts[n - 1]!), from: 0, to: n - 1 };
  for (const [i, j] of intersections) {
    const headCrossing = i / (n - 1) <= 0.25;
    const tailCrossing = (j + 1) / (n - 1) >= 0.75;
    if (headCrossing && tailCrossing && j - i > n * 0.4) {
      // Prefer the crossing that keeps the biggest loop.
      if (best.gap > 0 || j - i > best.to - best.from) best = { gap: 0, from: i + 1, to: j };
    }
  }
  return best;
}

/**
 * Resampled loop portion of a closed stroke, with overshoot trimmed and the
 * duplicate seam point removed, plus where that loop lies along the stroke.
 */
function trimToLoop(pts: Polyline, closure: Closure): { loop: Point[]; span: Loop } {
  let { from, to } = closure;
  if (closure.gap > 0) {
    // Ends meet without crossing: cut at the closest head/tail pair so a small
    // overshoot doesn't fold back across the seam.
    const n = pts.length;
    const w = Math.floor(n * 0.2);
    let best = dist(pts[0]!, pts[n - 1]!);
    for (let i = 0; i < w; i++) {
      for (let j = n - 1 - w; j < n; j++) {
        const d = dist(pts[i]!, pts[j]!);
        if (d < best) {
          best = d;
          from = i;
          to = j;
        }
      }
    }
  }
  const loop = resampleCount(pts.slice(from, to + 1), FEATURE_SAMPLES);
  const spacing = pathLength(loop) / Math.max(1, loop.length - 1);
  if (loop.length > 3 && dist(loop[0]!, loop[loop.length - 1]!) < spacing * 0.75) loop.pop();
  const last = Math.max(1, pts.length - 1);
  return { loop, span: { start: from / last, end: to / last } };
}

/** Pairs (i, j) of segment indices that cross, ignoring neighbouring segments. */
function findSelfIntersections(pts: Polyline): Array<[number, number]> {
  const hits: Array<[number, number]> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = i + 2; j < pts.length - 1; j++) {
      if (segmentsIntersect(pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!)) hits.push([i, j]);
    }
  }
  return hits;
}

/**
 * Detect a loop at one end of an open stroke (stick-then-ball or ball-then-stick).
 * A loop is either a self-intersection, or the stroke's tip returning close to
 * an earlier point that isn't the other tip.
 */
function findEndLoop(pts: Polyline, intersections: ReadonlyArray<[number, number]>): EndLoop | null {
  const n = pts.length;
  const total = pathLength(pts);
  const near = total * 0.06;
  const candidates: Array<{ at: 'start' | 'end'; from: number; to: number }> = [];

  for (const [i, j] of intersections) {
    if (j + 1 >= n * 0.85 && i >= n * 0.2) candidates.push({ at: 'end', from: i, to: n - 1 });
    if (i <= n * 0.15 && j + 1 <= n * 0.8) candidates.push({ at: 'start', from: 0, to: j + 1 });
  }
  // Tip returning to an earlier point without crossing.
  const minLoop = Math.floor(n * 0.15);
  for (let i = Math.floor(n * 0.2); i < n - 1 - minLoop; i++) {
    if (dist(pts[n - 1]!, pts[i]!) < near) {
      candidates.push({ at: 'end', from: i, to: n - 1 });
      break;
    }
  }
  for (let j = Math.ceil(n * 0.8); j > minLoop; j--) {
    if (dist(pts[0]!, pts[j]!) < near) {
      candidates.push({ at: 'start', from: 0, to: j });
      break;
    }
  }

  let best: EndLoop | null = null;
  for (const c of candidates) {
    const loopFraction = (c.to - c.from) / (n - 1);
    const stem = c.at === 'end' ? pts.slice(0, c.from + 1) : pts.slice(c.to);
    if (stem.length < 3) continue;
    const stemLength = pathLength(stem);
    const stemStraightness = stemLength > 0 ? dist(stem[0]!, stem[stem.length - 1]!) / stemLength : 0;
    if (!best || stemStraightness * (1 - Math.abs(loopFraction - 0.5)) >
      best.stemStraightness * (1 - Math.abs(best.loopFraction - 0.5))) {
      const junction = (c.at === 'end' ? c.from : c.to) / (n - 1);
      best = { at: c.at, loopFraction, stemStraightness, stemLength, junction };
    }
  }
  return best;
}

/**
 * Mirror the shape across each principal axis and measure how well the
 * reflection overlaps the original (mean nearest-neighbour distance).
 */
function symmetryScore(pts: Polyline): number {
  if (pts.length < 3) return 1;
  const pca = principalAxes(pts);
  const bbox = boundingBox(pts);
  const diag = Math.hypot(bbox.width, bbox.height) || 1;
  const minor = { x: -pca.major.y, y: pca.major.x };
  let best = 0;
  for (const axis of [pca.major, minor]) {
    let total = 0;
    for (const p of pts) {
      const r = reflect(p, pca.center, axis);
      let nearest = Infinity;
      for (const q of pts) nearest = Math.min(nearest, (r.x - q.x) ** 2 + (r.y - q.y) ** 2);
      total += Math.sqrt(nearest);
    }
    const score = 1 - ramp(total / pts.length / diag, 0.02, 0.15);
    best = Math.max(best, score);
  }
  return best;
}

function degenerateFeatures(points: Polyline): StrokeFeatures {
  const p = points[0] ?? { x: 0, y: 0 };
  return {
    pointCount: points.length,
    length: 0,
    bbox: { x: p.x, y: p.y, width: 0, height: 0 },
    diagonal: 0,
    aspectRatio: 1,
    elongation: 1,
    principalAngle: 0,
    closureGap: 0,
    closureRatio: 1,
    closedness: 0,
    isClosed: false,
    closedSpan: { start: 0, end: 1 },
    cornerCount: 0,
    corners: [],
    alternatingCorners: 0,
    totalTurning: 0,
    signedTurning: 0,
    windings: 0,
    curvatureVariance: 0,
    curvatureSignChanges: 0,
    straightness: 1,
    symmetry: 1,
    selfIntersections: 0,
    loops: [],
    endLoop: null,
    area: 0,
    circularity: 0,
    fillRatio: 0,
    radialDeviation: 0,
    radialTrend: 0,
    centroid: p,
    start: p,
    end: p,
  };
}
