/**
 * Data-driven archetype definitions. Everything the game needs to know about
 * an archetype lives here, keyed by the ids the classifier produces, so a new
 * weapon type can be added without touching engine code: the body builder in
 * src/physics reads `body`, and stats/damage read `combat`.
 */
import type { ArchetypeId } from '../drawing/archetypes';

/**
 * How the drawing is turned into bodies.
 * - rigid: one compound body (thick segments for open strokes, convex pieces for closed ones)
 * - rope:  a short rigid handle, the rest a chain of linked segments (whip)
 * - flail: a rigid handle, a chained middle and a solid head (mace)
 */
export type BuildKind = 'rigid' | 'rope' | 'flail';

/**
 * Where the fighter holds it.
 * - start:  where the pen first touched down ("you draw a weapon from the hilt")
 * - centre: the centre of mass (shields, throwables)
 * - handle: the end of an implied handle the game adds (hammer heads)
 */
export type GripRule = 'start' | 'centre' | 'handle';

/**
 * Which direction counts as "pointing at the enemy" when aiming.
 * - reach:     from the grip to the farthest point (blades, poles, whips)
 * - broadside: across the shape's long axis, so a shield's face meets the attack
 * - tip:       from the grip to the sharpest corner (arrowheads)
 */
export type ForwardRule = 'reach' | 'broadside' | 'tip';

export interface BodyRecipe {
  readonly build: BuildKind;
  readonly grip: GripRule;
  /** Grip position as a fraction of the stroke length from the start (grip: 'start'). */
  readonly gripInset: number;
  readonly forward: ForwardRule;
  /** Treat the main stroke as a filled solid even if its ends don't quite meet. */
  readonly solid: boolean;
  /** Multiplier on mass per unit of ink. */
  readonly density: number;
  /** Extra density on the far quarter of an open stroke (a spear is heavy at the tip). */
  readonly tipDensity: number;
  /** rope/flail: fraction of the stroke that stays a rigid handle. */
  readonly handleShare: number;
  /**
   * rope/flail: density multiplier for the links. A mace chain is iron: Matter's
   * joints also stretch when a light chain carries a much heavier head.
   */
  readonly chainDensity: number;
  /** Length of an implied handle relative to the head's size (0 = none). */
  readonly impliedHandle: number;
}

export interface CombatModifiers {
  /** Multiplier on impact damage (mass × speed at the contact point). */
  readonly damage: number;
  /** Multiplier on the push a hit gives (used from step 4). */
  readonly knockback: number;
  /** Hit points of the item before it breaks (scaled by drawing quality). */
  readonly durability: number;
}

export interface ArchetypeInfo {
  /** Display name. */
  readonly name: string;
  /** What gets stamped onto the page when recognised. */
  readonly stamp: string;
  /** How to draw it. */
  readonly drawHint: string;
  /** What it does in a fight. */
  readonly behaviour: string;
  readonly body: BodyRecipe;
  readonly combat: CombatModifiers;
}

const RIGID: BodyRecipe = {
  build: 'rigid',
  grip: 'start',
  gripInset: 0,
  forward: 'reach',
  solid: false,
  density: 1,
  tipDensity: 1,
  handleShare: 0,
  chainDensity: 1,
  impliedHandle: 0,
};

export const ARCHETYPE_INFO = {
  spear: {
    name: 'Spear',
    stamp: 'SPEAR!',
    drawHint: 'A long straight line',
    behaviour: 'Long reach, thrust attack, heavy at the tip',
    body: { ...RIGID, gripInset: 0.12, tipDensity: 2.5 },
    combat: { damage: 1.1, knockback: 1, durability: 100 },
  },
  dagger: {
    name: 'Dagger',
    stamp: 'DAGGER!',
    drawHint: 'A short straight line',
    behaviour: 'Fast, low damage, quick combos',
    body: { ...RIGID, density: 1.2 },
    combat: { damage: 0.9, knockback: 0.6, durability: 70 },
  },
  shield: {
    name: 'Shield',
    stamp: 'SHIELD!',
    drawHint: 'A circle or closed oval',
    behaviour: 'Blocks and deflects; bigger is heavier and slower',
    body: { ...RIGID, grip: 'centre', forward: 'broadside', solid: true, density: 0.9 },
    combat: { damage: 0.4, knockback: 1.2, durability: 160 },
  },
  lightning: {
    name: 'Lightning',
    stamp: 'ZAP!',
    drawHint: 'A zigzag with sharp corners',
    behaviour: 'Ranged electric zap that spends ink to fire',
    body: { ...RIGID, density: 0.8 },
    combat: { damage: 0.7, knockback: 0.6, durability: 80 },
  },
  whirlwind: {
    name: 'Whirlwind',
    stamp: 'WHIRL!',
    drawHint: 'A spiral, at least two turns',
    behaviour: 'Spinning area attack that pushes enemies away',
    body: { ...RIGID, grip: 'centre', forward: 'broadside', density: 0.6 },
    combat: { damage: 0.8, knockback: 1.4, durability: 90 },
  },
  whip: {
    name: 'Whip',
    stamp: 'WHIP!',
    drawHint: 'A smooth wavy line',
    behaviour: 'A real rope of chained physics segments',
    body: { ...RIGID, build: 'rope', handleShare: 0.18, density: 0.7 },
    combat: { damage: 0.9, knockback: 0.7, durability: 80 },
  },
  arrowhead: {
    name: 'Arrowhead',
    stamp: 'ARROW!',
    drawHint: 'A closed triangle',
    behaviour: 'Throw it as a projectile, then redraw it',
    body: { ...RIGID, grip: 'centre', forward: 'tip', solid: true, density: 0.8 },
    combat: { damage: 1.2, knockback: 0.8, durability: 60 },
  },
  hammer: {
    name: 'Hammer',
    stamp: 'HAMMER!',
    drawHint: 'A solid closed blob or box',
    behaviour: 'Slow, huge knockback, ground-pound shockwave',
    body: { ...RIGID, grip: 'handle', solid: true, density: 1.3, impliedHandle: 1.1 },
    combat: { damage: 1, knockback: 2, durability: 140 },
  },
  mace: {
    name: 'Mace',
    stamp: 'MACE!',
    drawHint: 'A stick with a ball at the end',
    behaviour: 'A swinging chained ball',
    body: { ...RIGID, build: 'flail', handleShare: 0.55, density: 1.1, chainDensity: 4 },
    combat: { damage: 1.1, knockback: 1.4, durability: 120 },
  },
  wild: {
    name: 'Wild object',
    stamp: 'WILD!',
    drawHint: 'Anything else',
    behaviour: 'Pure physics: a club shaped exactly like your drawing',
    body: RIGID,
    combat: { damage: 1, knockback: 1, durability: 100 },
  },
} as const satisfies Record<ArchetypeId, ArchetypeInfo>;
