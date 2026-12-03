import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/physics/fixedStep';
import { DAMAGE, computeImpact, effectiveMass, type RigidState } from '../../src/physics/impact';
import { aimTorque, wrapAngle } from '../../src/physics/wield';

describe('FixedStepper', () => {
  it('runs whole steps and carries the remainder', () => {
    const stepper = new FixedStepper(10);
    const steps: number[] = [];
    expect(stepper.advance(25, (dt) => steps.push(dt))).toBe(2);
    expect(stepper.alpha).toBeCloseTo(0.5);
    expect(stepper.advance(5, () => steps.push(10))).toBe(1);
    expect(steps).toEqual([10, 10, 10]);
  });

  it('caps steps per frame and drops the backlog after a long pause', () => {
    const stepper = new FixedStepper(10, 4);
    expect(stepper.advance(1000, () => {})).toBe(4);
    expect(stepper.alpha).toBe(0);
  });
});

describe('aimTorque', () => {
  const base = { angle: 0, angularVelocity: 0, target: 0, inertia: 100, gravityTorque: 0, frequency: 0.03, damping: 1, maxTorque: 5 };

  it('only holds against gravity when on target', () => {
    expect(aimTorque({ ...base, gravityTorque: 0.4 })).toBeCloseTo(-0.4);
  });

  it('turns the short way round', () => {
    expect(aimTorque({ ...base, angle: 3, target: -3 })).toBeGreaterThan(0);
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });

  it('is capped by the arm strength', () => {
    expect(aimTorque({ ...base, target: 2, inertia: 1e6 })).toBe(5);
    expect(aimTorque({ ...base, target: -2, inertia: 1e6 })).toBe(-5);
  });

  it('damps motion that is already heading to the target', () => {
    const still = aimTorque({ ...base, target: 1 });
    const moving = aimTorque({ ...base, target: 1, angularVelocity: 0.02 });
    expect(moving).toBeLessThan(still);
  });
});

describe('impact damage', () => {
  const rod: RigidState = { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, angularVelocity: 0, mass: 2, inertia: 2 * (100 ** 2) / 12 };
  const still: RigidState = { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, angularVelocity: 0, mass: 10, inertia: Infinity };

  it('feels the whole mass at the centre and less at the end of a rod', () => {
    expect(effectiveMass(rod, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(2);
    // Uniform rod, end hit, perpendicular: m / 4.
    expect(effectiveMass(rod, { x: 50, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(0.5);
  });

  it('scales with closing speed along the normal, above a threshold', () => {
    const moving = { ...rod, velocity: { x: 10, y: 0 } }; // 10 px/step = 600 px/s at 60 Hz
    const hit = computeImpact({ weapon: moving, target: still, contact: { x: 0, y: 0 }, normal: { x: 1, y: 0 }, stepMs: 1000 / 60, multiplier: 1 });
    expect(hit.speed).toBeCloseTo(600);
    expect(hit.damage).toBeCloseTo(DAMAGE.perMomentum * 2 * 600);
    const glancing = computeImpact({ weapon: moving, target: still, contact: { x: 0, y: 0 }, normal: { x: 0, y: 1 }, stepMs: 1000 / 60, multiplier: 1 });
    expect(glancing.damage).toBe(0);
  });

  it('counts the spin of the weapon at the contact point', () => {
    const spinning = { ...rod, angularVelocity: 0.2 }; // rad/step
    const tip = computeImpact({ weapon: spinning, target: still, contact: { x: 50, y: 0 }, normal: { x: 0, y: 1 }, stepMs: 1000 / 60, multiplier: 1 });
    expect(tip.speed).toBeCloseTo(0.2 * 50 * 60);
  });
});
