/**
 * Impact damage: momentum delivered at the contact point. The weapon's
 * effective mass there (heavy head vs. light tip) times the closing speed
 * along the contact normal, scaled by the archetype's damage modifier.
 */
import type { Point } from '../drawing/types';

export interface RigidState {
  readonly position: Point;
  /** px per step. */
  readonly velocity: Point;
  /** rad per step. */
  readonly angularVelocity: number;
  readonly mass: number;
  readonly inertia: number;
}

export const DAMAGE = {
  /** Damage per (mass · px/s) of delivered momentum. */
  perMomentum: 0.006,
  /** Closing speeds below this (px/s) are just touching. */
  minSpeed: 120,
  /** No single hit does more than this. */
  max: 40,
} as const;

/** Velocity of a point fixed to the body, px/ms. */
export function pointVelocity(body: RigidState, p: Point, stepMs: number): Point {
  const w = body.angularVelocity / stepMs;
  const rx = p.x - body.position.x;
  const ry = p.y - body.position.y;
  return { x: body.velocity.x / stepMs - w * ry, y: body.velocity.y / stepMs + w * rx };
}

/**
 * Mass "felt" at a contact point along normal n: 1 / (1/m + (r × n)² / I).
 * Hitting with a hammer's head feels its whole mass; with the end of a long
 * light pole, much less.
 */
export function effectiveMass(body: RigidState, p: Point, n: Point): number {
  const rx = p.x - body.position.x;
  const ry = p.y - body.position.y;
  const rn = rx * n.y - ry * n.x;
  const inverse = 1 / body.mass + (Number.isFinite(body.inertia) ? (rn * rn) / body.inertia : 0);
  return 1 / inverse;
}

export interface ImpactInput {
  readonly weapon: RigidState;
  readonly target: RigidState;
  readonly contact: Point;
  /** Unit contact normal. */
  readonly normal: Point;
  readonly stepMs: number;
  /** Archetype damage × drawing quality. */
  readonly multiplier: number;
}

export interface Impact {
  /** Closing speed along the normal, px/s. */
  readonly speed: number;
  readonly effectiveMass: number;
  readonly damage: number;
}

export function computeImpact(i: ImpactInput): Impact {
  const vw = pointVelocity(i.weapon, i.contact, i.stepMs);
  const vt = pointVelocity(i.target, i.contact, i.stepMs);
  const speed = Math.abs((vw.x - vt.x) * i.normal.x + (vw.y - vt.y) * i.normal.y) * 1000;
  const m = effectiveMass(i.weapon, i.contact, i.normal);
  const damage = speed < DAMAGE.minSpeed ? 0 : Math.min(DAMAGE.max, DAMAGE.perMomentum * m * speed * i.multiplier);
  return { speed, effectiveMass: m, damage };
}
