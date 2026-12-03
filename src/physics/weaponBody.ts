/**
 * WeaponPlan → Matter bodies and joints.
 *
 * Matter builds compound bodies by summing each part's own inertia, without
 * the parallel-axis term, so a spear made of segments would spin as easily
 * as one segment. We override every body's inertia with the value from the
 * plan (true inertia, raised only where joint stability needs it; see
 * solverInertia) so long and lopsided weapons really are harder to swing.
 */
import { dist } from '../drawing/geometry';
import type { Point } from '../drawing/types';
import { JOINT } from '../config/physics';
import { ownedFilter, type Body, type Composite, type Constraint, type MatterLib } from './matter';
import { polygonMass } from './polygon';
import { solverInertia, type SkinStroke, type WeaponPlan } from './weaponPlan';

export interface WeaponBody {
  readonly plan: WeaponPlan;
  /** Same order as plan.bodies; bodies[0] is held. */
  readonly bodies: readonly Body[];
  readonly joints: readonly Constraint[];
  /** Ink in each body's local frame (offset from its position, at angle 0). */
  readonly skin: readonly SkinStroke[];
  /** Grip in the held body's local frame. */
  readonly gripLocal: Point;
  /** Forward direction relative to the held body's angle. */
  readonly forwardOffset: number;
}

export interface SpawnOptions {
  /** World position of the grip. */
  readonly grip: Point;
  /** Rotation applied to the drawing (0 = as drawn). */
  readonly angle: number;
  /** Collision group of the owner (negative). */
  readonly group: number;
}

const SURFACE = { friction: 0.4, frictionStatic: 0.6, frictionAir: 0.004, restitution: 0.15 } as const;

export function spawnWeapon(M: MatterLib, world: Composite, plan: WeaponPlan, options: SpawnOptions): WeaponBody {
  const cos = Math.cos(options.angle);
  const sin = Math.sin(options.angle);
  const toWorld = (p: Point): Point => ({
    x: options.grip.x + p.x * cos - p.y * sin,
    y: options.grip.y + p.x * sin + p.y * cos,
  });
  const collisionFilter = ownedFilter(options.group);

  const bodies = plan.bodies.map((planned, index) => {
    const parts = planned.pieces.map((piece) => {
      const vertices = piece.polygon.map(toWorld);
      return M.Body.create({
        ...SURFACE,
        position: polygonMass(vertices, 1).centre,
        vertices,
        density: piece.density,
        collisionFilter,
        label: `weapon:${planned.role}`,
      });
    });
    const body = parts.length === 1 ? parts[0]! : M.Body.create({ ...SURFACE, parts, collisionFilter, label: `weapon:${planned.role}` });
    // Inertia about the centre of mass is rotation-invariant, so the plan's frame is fine.
    M.Body.setInertia(body, solverInertia(plan, index));
    body.plugin = { ...(body.plugin as object), weaponBody: index };
    return body;
  });

  const joints = plan.joints.map((j) => {
    const a = bodies[j.a]!;
    const b = bodies[j.b]!;
    const anchorA = toWorld(j.anchorA);
    const anchorB = toWorld(j.anchorB);
    return M.Constraint.create({
      bodyA: a,
      bodyB: b,
      pointA: { x: anchorA.x - a.position.x, y: anchorA.y - a.position.y },
      pointB: { x: anchorB.x - b.position.x, y: anchorB.y - b.position.y },
      length: dist(anchorA, anchorB),
      stiffness: JOINT.stiffness,
      damping: JOINT.damping,
      label: 'weapon:joint',
    });
  });

  const skin = plan.skin.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((p) => {
      const w = toWorld(p);
      const body = bodies[p.body]!;
      return { body: p.body, x: w.x - body.position.x, y: w.y - body.position.y };
    }),
  }));

  const held = bodies[0]!;
  for (const object of [...bodies, ...joints]) M.Composite.add(world, object);
  return {
    plan,
    bodies,
    joints,
    skin,
    gripLocal: { x: options.grip.x - held.position.x, y: options.grip.y - held.position.y },
    forwardOffset: options.angle + plan.forward - held.angle,
  };
}

export function removeWeapon(M: MatterLib, world: Composite, weapon: WeaponBody): void {
  for (const object of [...weapon.joints, ...weapon.bodies]) M.Composite.remove(world, object);
}

/** World position of a local point on a body (for rendering the skin). */
export function localToWorld(body: Body, local: Point): Point {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.position.x + local.x * c - local.y * s, y: body.position.y + local.x * s + local.y * c };
}

/** Current world position of the grip. */
export function gripPosition(weapon: WeaponBody): Point {
  return localToWorld(weapon.bodies[0]!, weapon.gripLocal);
}
