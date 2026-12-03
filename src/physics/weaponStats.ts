/**
 * Stats derived from the weapon's actual geometry and mass distribution,
 * plus the archetype's modifiers, for the "Reach 8 · Weight 6 · Speed 3" card.
 *
 * - Reach: farthest point from the grip.
 * - Weight: total mass (which is proportional to ink).
 * - Speed: inversely related to the moment of inertia about the grip, i.e.
 *   how hard the weapon is to swing. Dangling chain parts count half.
 * - Quality: from classification confidence. A clean drawing gets up to +20%,
 *   a messy one at worst -20%, so drawing skill matters but never cripples.
 */
import { ramp } from '../drawing/geometry';
import { ARCHETYPE_INFO } from '../config/archetypes';
import { FIGHTER } from '../config/physics';
import { RECOGNITION } from '../drawing/archetypes';
import { combineMass } from './polygon';
import { plannedMass, solverInertia, type WeaponPlan } from './weaponPlan';

export interface WeaponStats {
  /** World px from the grip to the farthest point. */
  readonly reach: number;
  readonly mass: number;
  /** Moment of inertia about the grip (dangling parts weighted by half). */
  readonly swingInertia: number;
  /** Fastest angular acceleration the arm can give it, rad/ms². */
  readonly swingAcceleration: number;
  /** 0.8 … 1.2 from classification confidence (1 for Wild). */
  readonly quality: number;
  readonly damage: number;
  readonly knockback: number;
  readonly durability: number;
  /** 1–10 ratings for display. */
  readonly ratings: { readonly reach: number; readonly weight: number; readonly speed: number };
}

/** Ranges that map onto the 1–10 ratings (calibrated on the fixture set). */
export const RATING_RANGES = {
  reach: [30, 180] as const,
  mass: [0.3, 6] as const,
  /** Inertia about the grip; smaller is faster. */
  inertia: [150, 100_000] as const,
};

const DANGLING_WEIGHT = 0.5;

const rating = (t: number) => Math.round(1 + 9 * Math.min(1, Math.max(0, t)));
const logRamp = (v: number, [lo, hi]: readonly [number, number]) => ramp(Math.log(Math.max(v, 1e-9)), Math.log(lo), Math.log(hi));

/** Confidence → quality multiplier. */
export function drawingQuality(archetype: string, confidence: number): number {
  if (archetype === 'wild') return 1;
  return 0.8 + 0.4 * ramp(confidence, RECOGNITION.wildThreshold, 1);
}

export function weaponStats(plan: WeaponPlan): WeaponStats {
  const masses = plan.bodies.map(plannedMass);
  const total = combineMass(masses);
  // Same inertia the simulation uses, moved to the grip (parallel axis).
  const swingInertia = masses.reduce((sum, m, i) => {
    const aboutGrip = solverInertia(plan, i) + m.mass * (m.centre.x ** 2 + m.centre.y ** 2);
    return sum + aboutGrip * (plan.bodies[i]!.role === 'held' ? 1 : DANGLING_WEIGHT);
  }, 0);

  let reach = 0;
  for (const body of plan.bodies) {
    for (const piece of body.pieces) for (const v of piece.polygon) reach = Math.max(reach, Math.hypot(v.x, v.y));
  }

  const combat = ARCHETYPE_INFO[plan.archetype].combat;
  const quality = drawingQuality(plan.archetype, plan.confidence);
  return {
    reach,
    mass: total.mass,
    swingInertia,
    swingAcceleration: FIGHTER.strength / Math.max(swingInertia, 1e-9),
    quality,
    damage: combat.damage * quality,
    knockback: combat.knockback * quality,
    durability: Math.round(combat.durability * quality),
    ratings: {
      reach: rating(ramp(reach, ...RATING_RANGES.reach)),
      weight: rating(logRamp(total.mass, RATING_RANGES.mass)),
      speed: rating(1 - logRamp(swingInertia, RATING_RANGES.inertia)),
    },
  };
}
