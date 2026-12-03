/**
 * Data-driven archetype definitions. Everything the game needs to know about
 * an archetype lives here, keyed by the ids the classifier produces, so a new
 * weapon type can be added without touching engine code.
 *
 * Step 2 only needs the display data; physics and gameplay modifiers are added
 * here in later steps.
 */
import type { ArchetypeId } from '../drawing/archetypes';

export interface ArchetypeInfo {
  /** Display name. */
  readonly name: string;
  /** What gets stamped onto the page when recognised. */
  readonly stamp: string;
  /** How to draw it. */
  readonly drawHint: string;
  /** What it does in a fight. */
  readonly behaviour: string;
}

export const ARCHETYPE_INFO = {
  spear: {
    name: 'Spear',
    stamp: 'SPEAR!',
    drawHint: 'A long straight line',
    behaviour: 'Long reach, thrust attack, heavy at the tip',
  },
  dagger: {
    name: 'Dagger',
    stamp: 'DAGGER!',
    drawHint: 'A short straight line',
    behaviour: 'Fast, low damage, quick combos',
  },
  shield: {
    name: 'Shield',
    stamp: 'SHIELD!',
    drawHint: 'A circle or closed oval',
    behaviour: 'Blocks and deflects; bigger is heavier and slower',
  },
  lightning: {
    name: 'Lightning',
    stamp: 'ZAP!',
    drawHint: 'A zigzag with sharp corners',
    behaviour: 'Ranged electric zap that spends ink to fire',
  },
  whirlwind: {
    name: 'Whirlwind',
    stamp: 'WHIRL!',
    drawHint: 'A spiral, at least two turns',
    behaviour: 'Spinning area attack that pushes enemies away',
  },
  whip: {
    name: 'Whip',
    stamp: 'WHIP!',
    drawHint: 'A smooth wavy line',
    behaviour: 'A real rope of chained physics segments',
  },
  arrowhead: {
    name: 'Arrowhead',
    stamp: 'ARROW!',
    drawHint: 'A closed triangle',
    behaviour: 'Throw it as a projectile, then redraw it',
  },
  hammer: {
    name: 'Hammer',
    stamp: 'HAMMER!',
    drawHint: 'A solid closed blob or box',
    behaviour: 'Slow, huge knockback, ground-pound shockwave',
  },
  mace: {
    name: 'Mace',
    stamp: 'MACE!',
    drawHint: 'A stick with a ball at the end',
    behaviour: 'A swinging chained ball',
  },
  wild: {
    name: 'Wild object',
    stamp: 'WILD!',
    drawHint: 'Anything else',
    behaviour: 'Pure physics: a club shaped exactly like your drawing',
  },
} as const satisfies Record<ArchetypeId, ArchetypeInfo>;
