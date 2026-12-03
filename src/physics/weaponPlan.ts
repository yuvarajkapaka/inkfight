/**
 * Drawing → weapon plan. This is the bridge between recognition and physics:
 * it decides which bodies the drawing becomes, where it is held and which way
 * it points, and pins every ink point to the body it rides on.
 *
 * The output is plain data in world units with the grip at the origin, so it
 * is unit-tested without a physics engine; weaponBody.ts turns it into Matter
 * bodies. See BodyRecipe in config/archetypes.ts for the per-archetype rules.
 */
import type { Classification } from '../drawing/classifier';
import { cleanStroke, rdp, resampleCount } from '../drawing/cleanup';
import { add, dist, dot, principalAxes, scale, sub, vec } from '../drawing/geometry';
import { FILL_COST_PER_AREA, strokeInk, type InkCost } from '../drawing/ink';
import type { StrokeFeatures } from '../drawing/features';
import type { ArchetypeId } from '../drawing/archetypes';
import type { Drawing, Point } from '../drawing/types';
import { ARCHETYPE_INFO, type BodyRecipe } from '../config/archetypes';
import { JOINT_INERTIA_FLOOR, LINK_LENGTH, MASS_PER_INK, STROKE_THICKNESS, WORLD_SCALE } from '../config/physics';
import { cumulativeLengths, pointAtLength, sliceByLength } from './path';
import { combineMass, convexHull, decomposeConvex, polygonMass, thickSegment, type MassProperties, type Polygon } from './polygon';

export interface Piece {
  /** Convex, positively oriented. */
  readonly polygon: Polygon;
  readonly density: number;
}

export interface PlannedBody {
  /** held: what the hand grips. link: a rope/chain segment. head: a flail's ball. */
  readonly role: 'held' | 'link' | 'head';
  readonly pieces: readonly Piece[];
}

/** A pin (or, if the anchors differ, a fixed-length rod) between two bodies. */
export interface PlannedJoint {
  readonly a: number;
  readonly b: number;
  readonly anchorA: Point;
  readonly anchorB: Point;
}

export interface SkinPoint {
  /** Index of the body this ink point moves with. */
  readonly body: number;
  readonly x: number;
  readonly y: number;
}

/** A visible ink line. `implied` marks parts the game added (a hammer's handle). */
export interface SkinStroke {
  readonly points: readonly SkinPoint[];
  readonly closed: boolean;
  readonly implied: boolean;
}

export interface WeaponPlan {
  readonly archetype: ArchetypeId;
  readonly confidence: number;
  /** bodies[0] is held. Coordinates: world px, grip at the origin, as drawn. */
  readonly bodies: readonly PlannedBody[];
  readonly joints: readonly PlannedJoint[];
  /** Direction (radians) that should point at the target when aiming. */
  readonly forward: number;
  readonly skin: readonly SkinStroke[];
  readonly ink: InkCost;
  readonly thickness: number;
}

/** Mass per world px² for a line of STROKE_THICKNESS (so mass ∝ ink length). */
const LINE_DENSITY = MASS_PER_INK / (WORLD_SCALE * STROKE_THICKNESS);
/** Lighter "wood" for handles the game adds itself. */
const IMPLIED_DENSITY_SCALE = 0.6;
/** RDP tolerance for physics outlines, as a fraction of the stroke's size. */
const OUTLINE_TOLERANCE = 0.015;

interface StrokeData {
  readonly features: StrokeFeatures;
  /** Cleaned, evenly spaced points in world units. */
  readonly points: Point[];
  /** RDP-simplified points in world units. */
  readonly simplified: Point[];
  readonly filled: boolean;
}

/** Mutable state while a plan is being assembled. */
class PlanBuilder {
  readonly bodies: Array<{ role: PlannedBody['role']; pieces: Piece[] }> = [{ role: 'held', pieces: [] }];
  readonly joints: PlannedJoint[] = [];
  readonly skin: Array<{ points: SkinPoint[]; closed: boolean; implied: boolean }> = [];
  constructor(readonly recipe: BodyRecipe) {}

  get lineDensity(): number {
    return LINE_DENSITY * this.recipe.density;
  }

  addBody(role: PlannedBody['role']): number {
    this.bodies.push({ role, pieces: [] });
    return this.bodies.length - 1;
  }

  /**
   * Thick segments along an open polyline. If `heavyEnd` is given, segments in
   * the quarter nearest that end get the recipe's tip density.
   */
  addOpen(body: number, stroke: readonly Point[], heavyEnd: 'start' | 'end' | null = null, densityScale = 1): void {
    const t = STROKE_THICKNESS;
    let pts = stroke;
    let cum = cumulativeLengths(pts);
    const total = cum[cum.length - 1] ?? 0;
    if (heavyEnd !== null && this.recipe.tipDensity !== 1) {
      // Cut at the quarter mark so even a single straight segment gets a heavy tip.
      const cut = heavyEnd === 'end' ? 0.75 * total : 0.25 * total;
      pts = [...sliceByLength(pts, 0, cut), ...sliceByLength(pts, cut, total).slice(1)];
      cum = cumulativeLengths(pts);
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      if (dist(a, b) < 0.5) continue;
      const mid = (cum[i - 1]! + cum[i]!) / 2 / Math.max(total, 1e-9);
      const fromHeavy = heavyEnd === 'end' ? 1 - mid : mid;
      const tip = heavyEnd !== null && fromHeavy < 0.25 ? this.recipe.tipDensity : 1;
      // Overlap neighbours by half a thickness so bends have no notches.
      const polygon = thickSegment(a, b, t, i > 1 ? t / 2 : 0, i < pts.length - 1 ? t / 2 : 0);
      this.bodies[body]!.pieces.push({ polygon, density: this.lineDensity * tip * densityScale });
    }
  }

  /** A filled solid whose mass comes from its ink (outline + area surcharge). */
  addFilled(body: number, polygons: Polygon[], ink: InkCost): void {
    const area = polygons.reduce((s, p) => s + polygonMass(p, 1).area, 0);
    if (area <= 0) return;
    const density = (MASS_PER_INK * this.recipe.density * ink.total) / area;
    for (const polygon of polygons) this.bodies[body]!.pieces.push({ polygon, density });
  }

  addSkin(points: readonly Point[], bodyOf: (i: number) => number, closed: boolean, implied = false): void {
    this.skin.push({ points: points.map((p, i) => ({ body: bodyOf(i), x: p.x, y: p.y })), closed, implied });
  }

  mass(body: number): MassProperties {
    return combineMass(this.bodies[body]!.pieces.map((p) => polygonMass(p.polygon, p.density)));
  }

  /** Chain of links along `pts`, hanging from body `from` at pts[0]. Returns the link body ids. */
  addChain(from: number, pts: readonly Point[]): number[] {
    const length = cumulativeLengths(pts).at(-1) ?? 0;
    const n = Math.max(2, Math.round(length / LINK_LENGTH));
    const joints = resampleCount(pts, n + 1);
    const links: number[] = [];
    let previous = from;
    for (let k = 0; k < n; k++) {
      const id = this.addBody('link');
      this.addOpen(id, [joints[k]!, joints[k + 1]!], null, this.recipe.chainDensity);
      this.joints.push({ a: previous, b: id, anchorA: joints[k]!, anchorB: joints[k]! });
      links.push(id);
      previous = id;
    }
    return links;
  }
}

/**
 * Turn a classified drawing into a weapon plan. Returns null for an empty
 * drawing.
 */
export function planWeapon(drawing: Drawing, result: Classification): WeaponPlan | null {
  const raw = drawing.filter((s) => s.length > 1);
  if (raw.length === 0 || result.features.strokes.length !== raw.length) return null;
  const recipe = ARCHETYPE_INFO[result.archetype].body;
  const primaryIndex = result.features.primaryIndex;

  const strokes: StrokeData[] = raw.map((s, i) => {
    const clean = cleanStroke(s);
    const features = result.features.strokes[i]!;
    return {
      features,
      points: clean.points.map((p) => scale(p, WORLD_SCALE)),
      simplified: clean.simplified.map((p) => scale(p, WORLD_SCALE)),
      filled: features.isClosed || (i === primaryIndex && recipe.solid),
    };
  });

  const b = new PlanBuilder(recipe);
  let grip: Point | null = null;

  if (recipe.build === 'flail') grip = buildFlail(b, strokes, primaryIndex);
  else if (recipe.build === 'rope' && !strokes[primaryIndex]!.filled) grip = buildRope(b, strokes, primaryIndex);
  if (grip === null) grip = buildRigid(b, strokes, primaryIndex);

  if (b.bodies[0]!.pieces.length === 0) {
    // Degenerate drawing (a tiny dot): give the hand a small lump of ink.
    const t = STROKE_THICKNESS;
    b.bodies[0]!.pieces.push({ polygon: thickSegment(vec(grip.x - t / 2, grip.y), vec(grip.x + t / 2, grip.y), t), density: b.lineDensity });
  }

  const forward = forwardAngle(b, strokes, primaryIndex, grip);
  const shift = (p: Point): Point => sub(p, grip);
  const ink = strokes.reduce(
    (acc, s) => {
      const c = strokeInk(s.features, s.filled);
      return { line: acc.line + c.line, fill: acc.fill + c.fill, total: acc.total + c.total };
    },
    { line: 0, fill: 0, total: 0 },
  );

  return {
    archetype: result.archetype,
    confidence: result.confidence,
    bodies: b.bodies.map((body) => ({
      role: body.role,
      pieces: body.pieces.map((p) => ({ polygon: p.polygon.map(shift), density: p.density })),
    })),
    joints: b.joints.map((j) => ({ ...j, anchorA: shift(j.anchorA), anchorB: shift(j.anchorB) })),
    forward,
    skin: b.skin.map((s) => ({ ...s, points: s.points.map((p) => ({ body: p.body, x: p.x - grip.x, y: p.y - grip.y })) })),
    ink,
    thickness: STROKE_THICKNESS,
  };
}

// ---------------------------------------------------------------------------
// Builders. Each returns the grip point (world units, before shifting).
// ---------------------------------------------------------------------------

function buildRigid(b: PlanBuilder, strokes: readonly StrokeData[], primaryIndex: number): Point {
  const recipe = b.recipe;
  const primary = strokes[primaryIndex]!;
  const heavyEnd = recipe.grip === 'start' ? 'end' : null;

  strokes.forEach((s, i) => {
    if (s.filled) {
      const loop = loopPoints(s);
      b.addFilled(0, outlineToConvex(loop), strokeInk(s.features, true));
      b.addSkin(loop, () => 0, true);
    } else {
      b.addOpen(0, s.simplified, i === primaryIndex ? heavyEnd : null);
      b.addSkin(s.points, () => 0, false);
    }
  });

  if (recipe.grip === 'handle' && recipe.impliedHandle > 0 && primary.filled) {
    return addImpliedHandle(b, loopPoints(primary));
  }
  if (recipe.grip === 'centre') return b.mass(0).centre;
  if (primary.filled) return primary.points[0]!;
  const cum = cumulativeLengths(primary.points);
  return pointAtLength(primary.points, recipe.gripInset * (cum.at(-1) ?? 0), cum);
}

/** Whip: a short rigid handle, then a chain of links following the drawn curve. */
function buildRope(b: PlanBuilder, strokes: readonly StrokeData[], primaryIndex: number): Point {
  const primary = strokes[primaryIndex]!;
  const pts = primary.points;
  const cum = cumulativeLengths(pts);
  const total = cum.at(-1) ?? 0;
  const handleLength = b.recipe.handleShare * total;

  b.addOpen(0, simplify(sliceByLength(pts, 0, handleLength)));
  const links = b.addChain(0, sliceByLength(pts, handleLength, total));
  const linkLength = (total - handleLength) / links.length;
  b.addSkin(pts, (i) => (cum[i]! <= handleLength ? 0 : links[Math.min(links.length - 1, Math.floor((cum[i]! - handleLength) / linkLength))]!), false);

  addOthersRigid(b, strokes, [primaryIndex]);
  return pts[0]!;
}

/**
 * Mace: the drawn stick becomes a rigid handle plus a chain, the loop becomes
 * a solid head on the end. Works for one stroke (stick then loop) or two
 * (stick + circle, in either order). Returns null if no stem/head split exists.
 */
function buildFlail(b: PlanBuilder, strokes: readonly StrokeData[], primaryIndex: number): Point | null {
  const split = splitMace(strokes, primaryIndex);
  if (!split) return null;
  const { stem, head, headInk, headStroke, stemStroke } = split;

  const stemCum = cumulativeLengths(stem);
  const stemLength = stemCum.at(-1) ?? 0;
  const handleLength = b.recipe.handleShare * stemLength;
  b.addOpen(0, simplify(sliceByLength(stem, 0, handleLength)));
  const links = b.addChain(0, sliceByLength(stem, handleLength, stemLength));
  const linkLength = (stemLength - handleLength) / links.length;
  const bodyAt = (s: number) => (s <= handleLength ? 0 : links[Math.min(links.length - 1, Math.floor((s - handleLength) / linkLength))]!);

  const headBody = b.addBody('head');
  const hull = convexHull(head);
  b.addFilled(headBody, [hull], headInk);
  const tip = stem.at(-1)!;
  b.joints.push({ a: links.at(-1)!, b: headBody, anchorA: tip, anchorB: nearestOnOrInside(hull, tip) });

  if (headStroke === stemStroke) {
    // One stroke: everything past the junction rides on the head; the rest
    // is stem, measured from the grip end.
    const s = strokes[stemStroke]!;
    const loop = s.features.endLoop!;
    const cum = cumulativeLengths(s.points);
    const total = cum.at(-1) ?? 0;
    const j = loop.junction * total;
    b.addSkin(
      s.points,
      (i) => {
        const along = cum[i]!;
        if (loop.at === 'end') return along >= j ? headBody : bodyAt(along);
        return along <= j ? headBody : bodyAt(total - along);
      },
      false,
    );
  } else {
    const s = strokes[stemStroke]!;
    const reversed = dist(s.points[0]!, stem[0]!) > dist(s.points.at(-1)!, stem[0]!);
    const cum = cumulativeLengths(s.points);
    const total = cum.at(-1) ?? 0;
    b.addSkin(s.points, (i) => bodyAt(reversed ? total - cum[i]! : cum[i]!), false);
    const h = strokes[headStroke]!;
    b.addSkin(h.filled ? loopPoints(h) : h.points, () => headBody, h.filled);
  }

  addOthersRigid(b, strokes, [stemStroke, headStroke]);
  return stem[0]!;
}

interface MaceSplit {
  /** Stick, ordered from the grip towards the head. */
  readonly stem: Point[];
  readonly head: Point[];
  readonly headInk: InkCost;
  readonly stemStroke: number;
  readonly headStroke: number;
}

function splitMace(strokes: readonly StrokeData[], primaryIndex: number): MaceSplit | null {
  const primary = strokes[primaryIndex]!;
  const loop = primary.features.endLoop;
  if (loop) {
    const pts = primary.points;
    const total = cumulativeLengths(pts).at(-1) ?? 0;
    const j = loop.junction * total;
    const stem = loop.at === 'end' ? sliceByLength(pts, 0, j) : sliceByLength(pts, j, total).reverse();
    const head = loop.at === 'end' ? sliceByLength(pts, j, total) : sliceByLength(pts, 0, j);
    return { stem, head, headInk: headInk(head), stemStroke: primaryIndex, headStroke: primaryIndex };
  }
  if (strokes.length < 2) return null;

  // Two strokes: the roundest closed one is the head, the longest open one the stick.
  let headStroke = -1;
  let best = 0.3;
  strokes.forEach((s, i) => {
    const score = s.features.closedness * s.features.circularity;
    if (score > best) [best, headStroke] = [score, i];
  });
  if (headStroke < 0) return null;
  let stemStroke = -1;
  strokes.forEach((s, i) => {
    if (i !== headStroke && !s.filled && (stemStroke < 0 || s.features.length > strokes[stemStroke]!.features.length)) stemStroke = i;
  });
  if (stemStroke < 0) return null;

  const h = strokes[headStroke]!;
  const head = h.filled ? loopPoints(h) : h.points;
  const centre = polygonMass(convexHull(head), 1).centre;
  const pts = strokes[stemStroke]!.points;
  const stem = dist(pts[0]!, centre) < dist(pts.at(-1)!, centre) ? [...pts].reverse() : [...pts];
  return { stem, head, headInk: strokeInk(h.features, true), stemStroke, headStroke };
}

/** Ink for a head cut out of a longer stroke (outline length + filled area). */
function headInk(head: readonly Point[]): InkCost {
  const line = (cumulativeLengths(head).at(-1) ?? 0) / WORLD_SCALE;
  const fill = (polygonMass(convexHull(head), 1).area / WORLD_SCALE ** 2) * FILL_COST_PER_AREA;
  return { line, fill, total: line + fill };
}

/**
 * Hammer heads are drawn without a handle, so add one: out of the head's
 * long side (perpendicular to its main axis, downwards as drawn), as long as
 * the head is wide. Light, so the centre of mass stays in the head.
 */
function addImpliedHandle(b: PlanBuilder, head: readonly Point[]): Point {
  const pca = principalAxes(head);
  const centre = b.mass(0).centre;
  let dir = vec(-pca.major.y, pca.major.x);
  if (dir.y < 0) dir = scale(dir, -1);
  let extent = 0;
  let minMajor = Infinity;
  let maxMajor = -Infinity;
  for (const p of head) {
    const d = sub(p, centre);
    extent = Math.max(extent, dot(d, dir));
    minMajor = Math.min(minMajor, dot(d, pca.major));
    maxMajor = Math.max(maxMajor, dot(d, pca.major));
  }
  const length = Math.max(28, b.recipe.impliedHandle * (maxMajor - minMajor));
  const start = add(centre, scale(dir, extent - STROKE_THICKNESS / 2));
  const end = add(centre, scale(dir, extent + length));
  b.addOpen(0, [start, end], null, IMPLIED_DENSITY_SCALE);
  b.addSkin([add(centre, scale(dir, extent)), end], () => 0, false, true);
  return add(end, scale(dir, -STROKE_THICKNESS));
}

/** Extra strokes that aren't part of a rope or flail ride rigidly on the handle. */
function addOthersRigid(b: PlanBuilder, strokes: readonly StrokeData[], skip: readonly number[]): void {
  strokes.forEach((s, i) => {
    if (skip.includes(i)) return;
    if (s.filled) {
      const loop = loopPoints(s);
      b.addFilled(0, outlineToConvex(loop), strokeInk(s.features, true));
      b.addSkin(loop, () => 0, true);
    } else {
      b.addOpen(0, s.simplified);
      b.addSkin(s.points, () => 0, false);
    }
  });
}

function forwardAngle(b: PlanBuilder, strokes: readonly StrokeData[], primaryIndex: number, grip: Point): number {
  const rule = b.recipe.forward;
  const angleTo = (p: Point) => Math.atan2(p.y - grip.y, p.x - grip.x);
  if (rule === 'tip') {
    const corners = strokes[primaryIndex]!.features.corners;
    if (corners.length > 0) {
      const sharpest = corners.reduce((m, c) => (Math.abs(c.angle) > Math.abs(m.angle) ? c : m));
      return angleTo(scale(sharpest.point, WORLD_SCALE));
    }
  }
  const held = b.skin.flatMap((s) => s.points).filter((p) => p.body === 0);
  if (rule === 'broadside' && held.length > 2) {
    const pca = principalAxes(held);
    return Math.atan2(pca.major.x, -pca.major.y);
  }
  let far = grip;
  for (const s of b.skin) for (const p of s.points) if (dist(p, grip) > dist(far, grip)) far = p;
  return far === grip ? 0 : angleTo(far);
}

// ---------------------------------------------------------------------------
// Outline helpers
// ---------------------------------------------------------------------------

/** The closed part of a stroke (overshoot trimmed), or the whole stroke. */
function loopPoints(s: StrokeData): Point[] {
  if (!s.features.isClosed) return s.points;
  const total = cumulativeLengths(s.points).at(-1) ?? 0;
  const { start, end } = s.features.closedSpan;
  return sliceByLength(s.points, start * total, end * total);
}

function simplify(pts: readonly Point[]): Point[] {
  return pts.length > 2 ? rdp(pts, 1) : [...pts];
}

/** Simplify a closed outline and split it into convex pieces. */
function outlineToConvex(loop: readonly Point[]): Polygon[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of loop) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const size = Math.hypot(maxX - minX, maxY - minY);
  const outline = rdp(loop, Math.max(1, size * OUTLINE_TOLERANCE));
  if (outline.length > 3 && dist(outline[0]!, outline.at(-1)!) < 1) outline.pop();
  const pieces = outline.length >= 3 ? decomposeConvex(outline) : [];
  return pieces.length > 0 ? pieces : [convexHull(loop)];
}

/** `p` if it lies inside the convex polygon, else the nearest point on its boundary. */
function nearestOnOrInside(poly: Polygon, p: Point): Point {
  let inside = true;
  let best = p;
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const c = poly[(i + 1) % poly.length]!;
    const ab = sub(c, a);
    if (ab.x * (p.y - a.y) - ab.y * (p.x - a.x) < 0) inside = false;
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(dot(ab, ab), 1e-9)));
    const q = add(a, scale(ab, t));
    const d = dist(p, q);
    if (d < bestD) [bestD, best] = [d, q];
  }
  return inside ? p : best;
}

/** Convenience for stats and tests: mass properties of each planned body. */
export function plannedMass(body: PlannedBody): MassProperties {
  return combineMass(body.pieces.map((p) => polygonMass(p.polygon, p.density)));
}

/**
 * The inertia a planned body gets in the simulation: its true moment of
 * inertia about its centre of mass, raised to the joint-stability floor
 * (JOINT_INERTIA_FLOOR · m · r², r = farthest joint anchor, the grip included
 * for the held body).
 */
export function solverInertia(plan: WeaponPlan, index: number): number {
  const m = plannedMass(plan.bodies[index]!);
  const anchors: Point[] = index === 0 ? [vec(0, 0)] : [];
  for (const j of plan.joints) {
    if (j.a === index) anchors.push(j.anchorA);
    if (j.b === index) anchors.push(j.anchorB);
  }
  let r2 = 0;
  for (const a of anchors) r2 = Math.max(r2, (a.x - m.centre.x) ** 2 + (a.y - m.centre.y) ** 2);
  return Math.max(m.inertia, JOINT_INERTIA_FLOOR * m.mass * r2);
}
