/**
 * The physics layer running in real Matter (headless), at the game's fixed
 * timestep: bodies match their plans, weapons can be aimed and held, joints
 * hold together, and the simulation is deterministic.
 */
import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '../../src/drawing/archetypes';
import { defaultClassifier } from '../../src/drawing/templates';
import type { Drawing } from '../../src/drawing/types';
import { FIGHTER } from '../../src/config/physics';
import { createFighterBody, moveFighter } from '../../src/physics/fighterBody';
import { gripPosition } from '../../src/physics/weaponBody';
import { planWeapon, plannedMass, solverInertia, type WeaponPlan } from '../../src/physics/weaponPlan';
import { Wield, wrapAngle } from '../../src/physics/wield';
import { loadFixtures } from '../helpers/fixtures';
import { Matter, createSim } from '../helpers/matter';
import { median } from '../helpers/stats';

const classifier = defaultClassifier();
const fixtures = loadFixtures();
const planFor = (d: Drawing): WeaponPlan => planWeapon(d, classifier.classify(d))!;
const plansOf = (a: ArchetypeId) => fixtures.filter((f) => f.archetype === a).map((f) => planFor(f.drawing));
const deg = (r: number) => (Math.abs(wrapAngle(r)) * 180) / Math.PI;

/** A fighter pinned in mid-air holding the weapon, pointing right. */
function holding(plan: WeaponPlan) {
  const sim = createSim();
  const fighter = createFighterBody(Matter, sim.world, 400, 200, -1);
  Matter.Body.setStatic(fighter, true);
  const wield = Wield.equip(Matter, sim.world, fighter, plan, FIGHTER.hand, 0, -1);
  return { sim, fighter, wield };
}

/** Milliseconds until the weapon first points within 10° of `target`. */
function timeToAim(plan: WeaponPlan, target: number): number {
  const { sim, wield } = holding(plan);
  sim.step(60, () => wield.aim(0));
  for (let i = 1; i <= 300; i++) {
    sim.step(1, () => wield.aim(target));
    if (deg(wield.forwardAngle - target) < 10) return (i * 1000) / 60;
  }
  return Infinity;
}

describe('spawned bodies', () => {
  it('match the plan: mass, centre of mass and inertia', () => {
    for (const f of fixtures.filter((_, i) => i % 3 === 0)) {
      const plan = planFor(f.drawing);
      const { wield } = holding(plan);
      wield.weapon.bodies.forEach((body, i) => {
        expect(body.mass).toBeCloseTo(plannedMass(plan.bodies[i]!).mass, 6);
        expect(body.inertia).toBeCloseTo(solverInertia(plan, i), 6);
      });
      const grip = gripPosition(wield.weapon);
      expect(grip.x).toBeCloseTo(400 + FIGHTER.hand.x, 6);
      expect(grip.y).toBeCloseTo(200 + FIGHTER.hand.y, 6);
      expect(deg(wield.forwardAngle)).toBeLessThan(1e-6);
    }
  });
});

describe('aiming', () => {
  it('lets the fighter hold every rigid fixture weapon level against gravity', () => {
    for (const f of fixtures.filter((x) => x.archetype !== 'whip' && x.archetype !== 'mace')) {
      const { sim, wield } = holding(planFor(f.drawing));
      sim.step(90, () => wield.aim(0));
      expect(deg(wield.forwardAngle), f.id).toBeLessThan(3);
    }
  });

  it('swings light weapons faster than heavy ones', () => {
    const t = (a: ArchetypeId) => median(plansOf(a).map((p) => timeToAim(p, -Math.PI / 2)));
    expect(t('dagger')).toBeLessThan(t('spear') + 1);
    expect(t('spear') * 3).toBeLessThan(t('hammer'));
    expect(t('hammer')).toBeLessThan(1500);
  });

  it('keeps rope and chain joints together while swinging hard', () => {
    for (const plan of [...plansOf('whip'), ...plansOf('mace')]) {
      const { sim, fighter, wield } = holding(plan);
      let worst = 0;
      let hand = 0;
      for (let i = 0; i < 180; i++) {
        sim.step(1, () => wield.aim(i % 60 < 30 ? -Math.PI / 2 : Math.PI / 4));
        for (const j of wield.weapon.joints) {
          const a = j.bodyA!;
          const b = j.bodyB!;
          const gap = Math.hypot(a.position.x + j.pointA.x - b.position.x - j.pointB.x, a.position.y + j.pointA.y - b.position.y - j.pointB.y);
          worst = Math.max(worst, gap - (j.length ?? 0));
        }
        const grip = gripPosition(wield.weapon);
        hand = Math.max(hand, Math.hypot(grip.x - fighter.position.x - FIGHTER.hand.x, grip.y - fighter.position.y - FIGHTER.hand.y));
      }
      // Full-strength 135° reversals twice a second: the worst case, momentarily.
      expect(worst).toBeLessThan(4);
      expect(hand).toBeLessThan(7);
    }
  });
});

describe('determinism', () => {
  it('replays identically from the same inputs', () => {
    const plan = planFor(fixtures.find((f) => f.archetype === 'mace')!.drawing);
    const run = () => {
      const sim = createSim();
      const fighter = createFighterBody(Matter, sim.world, 300, 400, -1);
      const wield = Wield.equip(Matter, sim.world, fighter, plan, FIGHTER.hand, 0, -1);
      for (let i = 0; i < 240; i++) {
        sim.step(1, () => {
          moveFighter(Matter, fighter, { x: i < 120 ? 1 : -1, jump: i === 30, grounded: fighter.position.y > 450 });
          wield.aim(Math.sin(i / 10) * 2);
        });
      }
      return [fighter.position.x, fighter.position.y, ...wield.weapon.bodies.flatMap((b) => [b.position.x, b.position.y, b.angle])];
    };
    expect(run()).toEqual(run());
  });
});
