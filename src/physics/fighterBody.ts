/**
 * The step-3 dummy fighter: an upright capsule that can run and jump. Step 4
 * replaces its look and adds HP, hit-stun and the rest; the body stays.
 */
import { FIGHTER, FIXED_STEP_MS } from '../config/physics';
import { ownedFilter, type Body, type Composite, type MatterLib } from './matter';

export function createFighterBody(M: MatterLib, world: Composite, x: number, y: number, group: number): Body {
  const body = M.Bodies.rectangle(x, y, FIGHTER.width, FIGHTER.height, {
    chamfer: { radius: FIGHTER.width / 2 - 1 },
    friction: 0,
    frictionStatic: 0,
    frictionAir: 0.01,
    restitution: 0,
    collisionFilter: ownedFilter(group),
    label: 'fighter',
  });
  M.Body.setMass(body, FIGHTER.mass);
  // Never tips over; the procedural animation in step 4 handles the look.
  M.Body.setInertia(body, Infinity);
  M.Composite.add(world, body);
  return body;
}

export interface MoveInput {
  /** -1 left, 0 none, 1 right. */
  readonly x: number;
  readonly jump: boolean;
  readonly grounded: boolean;
}

/**
 * Responsive platformer movement: ease horizontal speed towards the target
 * (faster on the ground than in the air), jump only when grounded.
 */
export function moveFighter(M: MatterLib, body: Body, input: MoveInput): void {
  const target = input.x * FIGHTER.runSpeed * FIXED_STEP_MS;
  const response = input.grounded ? 0.35 : 0.12;
  const vx = body.velocity.x + (target - body.velocity.x) * response;
  const vy = input.jump && input.grounded ? -FIGHTER.jumpSpeed * FIXED_STEP_MS : body.velocity.y;
  M.Body.setVelocity(body, { x: vx, y: vy });
}
