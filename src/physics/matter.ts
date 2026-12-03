/**
 * The slice of the Matter.js API the physics layer uses. It is passed in
 * rather than imported, so the same builders run inside Phaser (whose Matter
 * is exposed as `scene.matter.body`, `.bodies`, …) and headless in the tests
 * (Phaser's bundled Matter, required directly). Exactly one Matter instance
 * must create all bodies in a world, because body ids come from it.
 */
/// <reference types="phaser/types/matter" />

export type Body = MatterJS.BodyType;
export type Constraint = MatterJS.ConstraintType;
export type Composite = MatterJS.CompositeType;

export interface MatterLib {
  readonly Body: Pick<
    MatterJS.BodyFactory,
    'create' | 'setMass' | 'setInertia' | 'setPosition' | 'setAngle' | 'setVelocity' | 'setAngularVelocity' | 'setStatic'
  >;
  readonly Bodies: Pick<MatterJS.BodiesFactory, 'rectangle' | 'circle'>;
  readonly Constraint: Pick<MatterJS.ConstraintFactory, 'create'>;
  readonly Composite: Pick<MatterJS.CompositeFactory, 'add' | 'remove'>;
}

/** Collision categories. Static scenery uses Matter's default category (1). */
export const CATEGORY = { world: 0x0001, owned: 0x0002, target: 0x0004 } as const;

/**
 * Collision settings for everything a fighter owns (body, weapon, chain
 * links): a shared negative group never collides with itself.
 */
export function ownedFilter(group: number): { group: number; category: number; mask: number } {
  return { group, category: CATEGORY.owned, mask: 0xffffffff };
}

/** Training targets: hit by fighters and weapons, but free of the scenery. */
export const TARGET_FILTER = { group: 0, category: CATEGORY.target, mask: CATEGORY.owned } as const;
