/**
 * Stage 4 — Classification.
 *
 * Two independent opinions are fused for each shape family:
 *
 *  1. Feature rules: fuzzy scores (0..1) built from the geometric features,
 *     e.g. a shield needs closedness × circularity × few corners. Rules are
 *     readable and tunable, and they degrade gracefully: a wobbly circle
 *     still scores as a circle, just lower.
 *  2. $P template match: similarity to the nearest stored template of that
 *     family. It catches holistic "looks like" cues the rules miss.
 *
 *     fused = ruleWeight · rule + (1 − ruleWeight) · template
 *
 * Families then map to archetypes (a line becomes a spear or a dagger by
 * length). If nothing scores above the wild threshold, the drawing is a Wild
 * object: still a perfectly good physics club, just without a special power.
 *
 * The fused score doubles as the confidence, which gameplay uses to scale
 * archetype bonuses (a clean circle makes a better shield).
 */
import {
  ARCHETYPES,
  FAMILY_ARCHETYPE,
  RECOGNITION,
  SHAPE_FAMILIES,
  type ArchetypeId,
  type ShapeFamily,
} from './archetypes';
import { extractDrawingFeatures, type DrawingFeatures, type StrokeFeatures } from './features';
import { clamp, dist, ramp } from './geometry';
import { matchAll, normalizeCloud, type Template } from './pdollar';
import type { Polyline } from './types';

export interface FamilyScore {
  readonly rule: number;
  readonly template: number;
  readonly fused: number;
}

export interface Classification {
  readonly archetype: ArchetypeId;
  /** 0..1: how strongly the drawing matches the reported archetype. */
  readonly confidence: number;
  /** Best non-wild archetype, even when the result is Wild. */
  readonly closest: Exclude<ArchetypeId, 'wild'>;
  readonly scores: Readonly<Record<ArchetypeId, number>>;
  readonly families: Readonly<Record<ShapeFamily, FamilyScore>>;
  readonly features: DrawingFeatures;
}

export type FamilyTemplate = Template<ShapeFamily>;

/**
 * $P distance → similarity. Calibrated on the fixture set (scripts/
 * evaluate-classifier.ts): the right family's distance is ~0.33 median
 * (p90 0.64); the nearest wrong family ~0.9 median; unrecognisable
 * doodles ~1.2.
 */
const TEMPLATE_DISTANCE_GOOD = 0.35;
const TEMPLATE_DISTANCE_BAD = 1.4;

export class Classifier {
  constructor(private readonly templates: readonly FamilyTemplate[]) {}

  classify(drawing: readonly Polyline[]): Classification {
    const features = extractDrawingFeatures(drawing);
    const rules = ruleScores(features);
    const template = this.templateScores(drawing);
    const families = {} as Record<ShapeFamily, FamilyScore>;
    for (const family of SHAPE_FAMILIES) {
      const r = rules[family];
      const t = template[family];
      families[family] = { rule: r, template: t, fused: fuse(r, t) };
    }
    return decide(families, features);
  }

  private templateScores(drawing: readonly Polyline[]): Record<ShapeFamily, number> {
    const scores = Object.fromEntries(SHAPE_FAMILIES.map((f) => [f, 0])) as Record<ShapeFamily, number>;
    const strokes = drawing.filter((s) => s.length > 1);
    if (strokes.length === 0 || this.templates.length === 0) return scores;
    const distances = matchAll(normalizeCloud(strokes), this.templates);
    for (const [family, d] of distances) {
      scores[family] = 1 - ramp(d, TEMPLATE_DISTANCE_GOOD, TEMPLATE_DISTANCE_BAD);
    }
    return scores;
  }
}

/**
 * Templates only refine a rule decision; they can't invent one. A shape that
 * fails the rules outright (e.g. an open stroke for "circle") is capped low.
 */
function fuse(rule: number, template: number): number {
  const w = RECOGNITION.ruleWeight;
  const fused = w * rule + (1 - w) * template;
  return rule < 0.15 ? Math.min(fused, rule + 0.1) : fused;
}

function decide(families: Record<ShapeFamily, FamilyScore>, features: DrawingFeatures): Classification {
  const length = features.strokes[features.primaryIndex]?.length ?? 0;
  const spear = ramp(length, RECOGNITION.spearLength[0], RECOGNITION.spearLength[1]);
  const scores = Object.fromEntries(ARCHETYPES.map((a) => [a, 0])) as Record<ArchetypeId, number>;
  scores.spear = families.line.fused * spear;
  scores.dagger = families.line.fused * (1 - spear);
  for (const [family, archetype] of Object.entries(FAMILY_ARCHETYPE) as Array<[ShapeFamily, ArchetypeId]>) {
    scores[archetype] = families[family].fused;
  }

  let closest: Exclude<ArchetypeId, 'wild'> = 'spear';
  for (const a of ARCHETYPES) {
    if (a !== 'wild' && scores[a] > scores[closest]) closest = a;
  }
  const best = scores[closest];
  // Spear/dagger split a line's score; judge "is it a line at all?" on the whole.
  const bestFamilyScore = closest === 'spear' || closest === 'dagger' ? families.line.fused : best;
  // Mirror of the best score around the threshold: Wild outscores the best
  // family exactly when that family falls below the threshold.
  const threshold = RECOGNITION.wildThreshold;
  scores.wild = clamp(2 * threshold - bestFamilyScore);

  const isWild = features.strokeCount === 0 || bestFamilyScore < threshold;
  return {
    archetype: isWild ? 'wild' : closest,
    confidence: isWild ? scores.wild : bestFamilyScore,
    closest,
    scores,
    families,
    features,
  };
}

// ---------------------------------------------------------------------------
// Feature rules
// ---------------------------------------------------------------------------

/** 1 inside [lo, hi], fading to 0 over `soft` outside it. */
function band(v: number, lo: number, hi: number, soft: number): number {
  return ramp(v, lo - soft, lo) * (1 - ramp(v, hi, hi + soft));
}

export function ruleScores(drawing: DrawingFeatures): Record<ShapeFamily, number> {
  const empty = Object.fromEntries(SHAPE_FAMILIES.map((f) => [f, 0])) as Record<ShapeFamily, number>;
  const primary = drawing.strokes[drawing.primaryIndex];
  if (!primary) return empty;

  const single = strokeRules(primary);
  if (drawing.strokeCount === 1) return single;

  // Multi-stroke: classify by the dominant stroke, discounted by how much of
  // the ink it accounts for, plus the dedicated two-stroke mace rule.
  const share = primary.length / Math.max(drawing.totalLength, 1);
  const discount = 0.5 + 0.5 * ramp(share, 0.5, 0.9);
  const scores = { ...empty };
  for (const family of SHAPE_FAMILIES) scores[family] = single[family] * discount;
  scores.mace = Math.max(scores.mace, twoStrokeMace(drawing.strokes));
  return scores;
}

function strokeRules(f: StrokeFeatures): Record<ShapeFamily, number> {
  const open = 1 - f.closedness;
  const corners = f.cornerCount;

  const line = ramp(f.straightness, 0.85, 0.96) * open * (corners === 0 ? 1 : 0.5);

  const fewCorners = corners <= 1 ? 1 : corners === 2 ? 0.6 : 0.2;
  const circle =
    f.closedness *
    ramp(f.circularity, 0.65, 0.85) *
    (1 - ramp(f.radialDeviation, 0.15, 0.3)) *
    (1 - ramp(f.elongation, 1.45, 1.9)) *
    fewCorners;

  const threeCorners = corners === 3 ? 1 : corners === 2 || corners === 4 ? 0.35 : 0;
  const triangle = f.closedness * threeCorners * (1 - ramp(f.fillRatio, 0.68, 0.85));

  // The catch-all for solid closed shapes; capped below 1 so a confident
  // circle or triangle wins over it.
  const blob = 0.85 * f.closedness * ramp(f.fillRatio, 0.45, 0.6) * (corners === 3 ? 0.5 : 1);

  // Zigzag vs wave: both bend back and forth; what differs is how many of the
  // bends are sharp corners. (bends ≈ curvature flips + 1)
  const sharpness = corners / (f.curvatureSignChanges + 1);
  const notCoiled = 1 - ramp(f.windings, 1, 1.5);

  const zigzag =
    open *
    ramp(corners, 1, 2) *
    ramp(sharpness, 0.2, 0.45) *
    (0.6 + 0.4 * ramp(f.alternatingCorners, 0, 1.5)) *
    notCoiled;

  const wave =
    open *
    ramp(f.curvatureSignChanges, 1.5, 3.5) *
    (1 - ramp(sharpness, 0.2, 0.45)) *
    (1 - ramp(f.straightness, 0.9, 0.97)) *
    notCoiled;

  const spiral = ramp(f.windings, 1.3, 1.9) * ramp(Math.abs(f.radialTrend), 0.5, 0.8) * (1 - 0.5 * f.closedness);

  let mace = 0;
  if (f.endLoop) {
    const e = f.endLoop;
    mace = ramp(e.stemStraightness, 0.8, 0.95) * band(e.loopFraction, 0.3, 0.75, 0.15) * ramp(e.stemLength, 60, 120);
  }

  return { line, circle, zigzag, spiral, wave, triangle, blob, mace };
}

/** A straight stick plus a round closed ball sitting at one of its ends. */
function twoStrokeMace(strokes: readonly StrokeFeatures[]): number {
  let best = 0;
  for (const stick of strokes) {
    const stickScore = ramp(stick.straightness, 0.85, 0.96) * (1 - stick.closedness) * ramp(stick.length, 60, 120);
    if (stickScore === 0) continue;
    for (const ball of strokes) {
      if (ball === stick) continue;
      const ballScore = ball.closedness * ramp(ball.circularity, 0.55, 0.8);
      if (ballScore === 0) continue;
      const radius = Math.sqrt(ball.area / Math.PI);
      const gap = Math.min(dist(ball.centroid, stick.start), dist(ball.centroid, stick.end)) - radius;
      const touching = 1 - ramp(gap, 0.1 * stick.length, 0.35 * stick.length);
      // The ball should be a head, not bigger than the handle is long.
      const proportion = 1 - ramp(radius * 2, stick.length, stick.length * 1.5);
      best = Math.max(best, stickScore * ballScore * touching * proportion);
    }
  }
  return best;
}
