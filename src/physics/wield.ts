/**
 * Holding and aiming a weapon. The weapon hangs from the fighter's hand on a
 * pin joint, so it swings with real momentum; aiming applies a torque, never
 * sets the angle directly. The torque is capped by the arm's strength, so a
 * light dagger snaps to the target while a big hammer winds up slowly. That
 * is where "swing speed is inversely related to moment of inertia" comes from.
 */
import type { Point } from '../drawing/types';
import { FIGHTER, FIXED_STEP_MS, GRAVITY, HAND_JOINT } from '../config/physics';
import type { Body, Composite, Constraint, MatterLib } from './matter';
import { gripPosition, removeWeapon, spawnWeapon, type WeaponBody } from './weaponBody';
import type { WeaponPlan } from './weaponPlan';

export interface AimInput {
  /** Current forward angle, radians. */
  readonly angle: number;
  /** rad/ms. */
  readonly angularVelocity: number;
  readonly target: number;
  /** Moment of inertia about the pivot (the hand). */
  readonly inertia: number;
  /** Torque gravity applies about the pivot right now. */
  readonly gravityTorque: number;
  readonly frequency: number;
  readonly damping: number;
  readonly maxTorque: number;
}

/** Wrap to [-π, π). */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/**
 * A critically damped PD controller in acceleration terms (so it behaves the
 * same for any weapon until the strength cap kicks in), plus gravity
 * compensation, clamped to the arm's maximum torque.
 */
export function aimTorque(i: AimInput): number {
  const error = wrapAngle(i.target - i.angle);
  const accel = i.frequency ** 2 * error - 2 * i.damping * i.frequency * i.angularVelocity;
  const torque = i.inertia * accel - i.gravityTorque;
  return Math.max(-i.maxTorque, Math.min(i.maxTorque, torque));
}

export class Wield {
  private constructor(
    readonly weapon: WeaponBody,
    readonly owner: Body,
    readonly joint: Constraint,
  ) {}

  /** Spawn `plan` in the owner's hand, pointing at `aim` (radians), and pin it there. */
  static equip(M: MatterLib, world: Composite, owner: Body, plan: WeaponPlan, hand: Point, aim: number, group: number): Wield {
    const grip = { x: owner.position.x + hand.x, y: owner.position.y + hand.y };
    const weapon = spawnWeapon(M, world, plan, { grip, angle: aim - plan.forward, group });
    const joint = M.Constraint.create({
      bodyA: owner,
      pointA: { ...hand },
      bodyB: weapon.bodies[0]!,
      pointB: { ...weapon.gripLocal },
      length: 0,
      stiffness: HAND_JOINT.stiffness,
      damping: HAND_JOINT.damping,
      label: 'hand',
    });
    M.Composite.add(world, joint);
    return new Wield(weapon, owner, joint);
  }

  /** Move the hand (relative to the owner's centre), e.g. when turning around. */
  setHand(hand: Point): void {
    this.joint.pointA = { ...hand };
  }

  get held(): Body {
    return this.weapon.bodies[0]!;
  }

  /** Forward direction of the weapon in the world right now. */
  get forwardAngle(): number {
    return this.held.angle + this.weapon.forwardOffset;
  }

  /** Apply this step's aiming torque towards `target` (radians). Call once per fixed step. */
  aim(target: number, strength: number = FIGHTER.strength): number {
    const held = this.held;
    const pivot = gripPosition(this.weapon);
    const r = { x: held.position.x - pivot.x, y: held.position.y - pivot.y };
    const torque = aimTorque({
      angle: this.forwardAngle,
      angularVelocity: held.angularVelocity / FIXED_STEP_MS,
      target,
      inertia: held.inertia + held.mass * (r.x * r.x + r.y * r.y),
      gravityTorque: r.x * held.mass * GRAVITY,
      frequency: FIGHTER.aimFrequency,
      damping: FIGHTER.aimDamping,
      maxTorque: strength,
    });
    held.torque += torque;
    return torque;
  }

  drop(M: MatterLib, world: Composite): void {
    M.Composite.remove(world, this.joint);
  }

  destroy(M: MatterLib, world: Composite): void {
    this.drop(M, world);
    removeWeapon(M, world, this.weapon);
  }
}
