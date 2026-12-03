/**
 * Physical constants shared by the body builder, the sandbox and (later) the
 * fight scene. Units: world pixels, milliseconds, Matter mass units.
 */

/** Drawing canvas (512 units) → world pixels. Drawings keep their drawn size. */
export const WORLD_SCALE = 0.45;

/** Collision thickness of an ink line, world px. */
export const STROKE_THICKNESS = 7;

/** Mass per unit of ink (drawing-canvas px). Mass is proportional to ink used. */
export const MASS_PER_INK = 0.003;

/** Rope and chain links are about this long, world px. */
export const LINK_LENGTH = 14;

/** Fixed physics step: 60 Hz, independent of the display's frame rate. */
export const FIXED_STEP_MS = 1000 / 60;

/** Matter's default gravity (y = 1, scale = 0.001) as an acceleration, px/ms². */
export const GRAVITY = 0.001;

/**
 * Matter's position-based joint solver over-rotates a body whose inertia
 * about its centre of mass is below m·r² (r = distance to a joint anchor),
 * and blows up. Matter hides this by multiplying every polygon's inertia by 4.
 * We use the true inertia (parallel-axis, from the plan) and only raise it to
 * this floor where a joint needs it. Measured: unstable below 1.0, stable from it.
 */
export const JOINT_INERTIA_FLOOR = 1.2;

/** Matter solver iterations (the game and the headless tests share these). */
export const SOLVER = { positionIterations: 8, velocityIterations: 6, constraintIterations: 4 } as const;

/** Joint settings for chain links (rope, flail) and the hand. */
export const JOINT = { stiffness: 1, damping: 0.08 } as const;
export const HAND_JOINT = { stiffness: 1, damping: 0.1 } as const;

export const FIGHTER = {
  width: 34,
  height: 88,
  mass: 10,
  /** Hand position relative to the body centre, facing right. */
  hand: { x: 15, y: -8 },
  /** Max torque the arm can apply to a weapon (mass·px²/ms²). */
  strength: 4,
  /** Aim controller: natural frequency (rad/ms) and damping ratio. */
  aimFrequency: 0.034,
  aimDamping: 1,
  runSpeed: 0.32,
  jumpSpeed: 0.5,
} as const;
