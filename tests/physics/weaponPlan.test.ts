import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '../../src/drawing/archetypes';
import type { Classification } from '../../src/drawing/classifier';
import { dist, signedArea, vec } from '../../src/drawing/geometry';
import { defaultClassifier } from '../../src/drawing/templates';
import type { Drawing, Point } from '../../src/drawing/types';
import { WORLD_SCALE } from '../../src/config/physics';
import { combineMass, isConvex } from '../../src/physics/polygon';
import { planWeapon, plannedMass, solverInertia, type WeaponPlan } from '../../src/physics/weaponPlan';
import { loadFixtures } from '../helpers/fixtures';
import { circle, line, polygon } from '../helpers/shapes';

const classifier = defaultClassifier();
const fixtures = loadFixtures();

const asDrawing = (...strokes: Point[][]): Drawing => strokes.map((s) => s.map((p, i) => ({ ...p, t: i * 8, pressure: 0.5 })));

function plan(drawing: Drawing, archetype?: ArchetypeId): WeaponPlan {
  const result = classifier.classify(drawing);
  const forced: Classification = archetype ? { ...result, archetype } : result;
  const p = planWeapon(drawing, forced);
  if (!p) throw new Error('no plan');
  return p;
}

const totalMass = (p: WeaponPlan) => combineMass(p.bodies.map(plannedMass));

describe('planWeapon on every fixture', () => {
  it.each(fixtures.map((f) => [f.id, f] as const))('%s builds a valid plan', (_, f) => {
    const p = plan(f.drawing);
    expect(p.bodies.length).toBeGreaterThan(0);
    expect(p.bodies[0]!.role).toBe('held');
    for (const body of p.bodies) {
      expect(body.pieces.length).toBeGreaterThan(0);
      for (const piece of body.pieces) {
        expect(isConvex(piece.polygon)).toBe(true);
        expect(signedArea(piece.polygon)).toBeGreaterThan(0);
        expect(piece.density).toBeGreaterThan(0);
        for (const v of piece.polygon) expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
      }
    }
    for (const j of p.joints) {
      expect(j.a).toBeLessThan(p.bodies.length);
      expect(j.b).toBeLessThan(p.bodies.length);
    }
    for (const s of p.skin) for (const pt of s.points) expect(pt.body).toBeLessThan(p.bodies.length);
    expect(Number.isFinite(p.forward)).toBe(true);
  });
});

describe('build recipes', () => {
  const byArchetype = (a: ArchetypeId) => fixtures.filter((f) => f.archetype === a).map((f) => plan(f.drawing));

  it('turns whips into a handle plus a chain of links', () => {
    for (const p of byArchetype('whip')) {
      const links = p.bodies.filter((b) => b.role === 'link');
      expect(links.length).toBeGreaterThanOrEqual(3);
      expect(p.joints).toHaveLength(p.bodies.length - 1);
    }
  });

  it('turns maces into a handle, a chain and a solid head', () => {
    for (const p of byArchetype('mace')) {
      expect(p.bodies.filter((b) => b.role === 'head')).toHaveLength(1);
      expect(p.bodies.filter((b) => b.role === 'link').length).toBeGreaterThanOrEqual(2);
      // The head is the heaviest single body.
      const masses = p.bodies.map((b) => plannedMass(b).mass);
      expect(masses[p.bodies.findIndex((b) => b.role === 'head')]).toBe(Math.max(...masses));
    }
  });

  it('keeps everything else as one rigid body', () => {
    for (const a of ['spear', 'dagger', 'shield', 'lightning', 'whirlwind', 'arrowhead', 'hammer', 'wild'] as const) {
      for (const p of byArchetype(a)) expect(p.bodies).toHaveLength(1);
    }
  });

  it('gives hammers an implied handle with the weight in the head', () => {
    for (const p of byArchetype('hammer')) {
      expect(p.skin.some((s) => s.implied)).toBe(true);
      const com = totalMass(p).centre;
      const reach = Math.max(...p.skin.flatMap((s) => s.points).map((q) => Math.hypot(q.x, q.y)));
      expect(Math.hypot(com.x, com.y)).toBeGreaterThan(0.55 * reach);
    }
  });

  it('holds shields at their centre of mass', () => {
    for (const p of byArchetype('shield')) {
      const com = totalMass(p).centre;
      expect(Math.hypot(com.x, com.y)).toBeLessThan(0.5);
    }
  });
});

describe('mass, grip and balance', () => {
  it('makes mass proportional to ink', () => {
    const short = totalMass(plan(asDrawing(line(vec(100, 100), vec(250, 100))), 'wild')).mass;
    const long = totalMass(plan(asDrawing(line(vec(100, 100), vec(400, 100))), 'wild')).mass;
    expect(long / short).toBeCloseTo(2, 1);
  });

  it('charges closed shapes for their area', () => {
    const small = plan(asDrawing(circle(256, 256, 50)));
    const big = plan(asDrawing(circle(256, 256, 100)));
    expect(small.archetype).toBe('shield');
    expect(big.ink.fill / small.ink.fill).toBeCloseTo(4, 0);
    expect(totalMass(big).mass).toBeGreaterThan(2.5 * totalMass(small).mass);
  });

  it('holds a spear near where the pen started, with the weight towards the tip', () => {
    const p = plan(asDrawing(line(vec(60, 256), vec(460, 256))));
    expect(p.archetype).toBe('spear');
    const length = 400 * WORLD_SCALE;
    const tip = p.skin[0]!.points.at(-1)!;
    expect(Math.hypot(tip.x, tip.y)).toBeCloseTo(0.88 * length, -1);
    // Uniform would put the centre of mass at 0.38 of the length from the grip.
    expect(totalMass(p).centre.x).toBeGreaterThan(0.45 * length);
    expect(p.forward).toBeCloseTo(0, 1);
  });

  it('points the way the stroke was drawn', () => {
    const p = plan(asDrawing(line(vec(460, 256), vec(60, 256))));
    expect(Math.abs(p.forward)).toBeCloseTo(Math.PI, 1);
  });

  it('puts the centre of mass of a lopsided drawing off its axis', () => {
    // An L: the fighter holds the top; the foot sticks out to one side.
    const p = plan(asDrawing([...line(vec(150, 60), vec(150, 400)), ...line(vec(150, 400), vec(300, 400)).slice(1)]), 'wild');
    const com = totalMass(p).centre;
    const axis = { x: Math.cos(p.forward), y: Math.sin(p.forward) };
    const offAxis = Math.abs(com.x * axis.y - com.y * axis.x);
    expect(offAxis).toBeGreaterThan(5);
  });

  it('never gives a joint less inertia than the solver can handle', () => {
    for (const f of fixtures.filter((x) => x.archetype === 'whip' || x.archetype === 'hammer')) {
      const p = plan(f.drawing);
      p.bodies.forEach((b, i) => expect(solverInertia(p, i)).toBeGreaterThanOrEqual(plannedMass(b).inertia));
    }
  });

  it('builds a two-stroke mace in either order', () => {
    const stick = line(vec(100, 400), vec(300, 200));
    const ball = circle(340, 160, 50);
    for (const d of [asDrawing(stick, ball), asDrawing(ball, stick)]) {
      const p = plan(d);
      expect(p.archetype).toBe('mace');
      expect(p.bodies.some((b) => b.role === 'head')).toBe(true);
      // Held at the end of the stick away from the ball.
      const start = asDrawing(stick)[0]![0]!;
      const headCentre = plannedMass(p.bodies.find((b) => b.role === 'head')!).centre;
      expect(dist(headCentre, vec(0, 0))).toBeGreaterThan(dist(vec(start.x, start.y), vec(340, 160)) * WORLD_SCALE * 0.8);
    }
  });

  it('returns null for an empty drawing', () => {
    const empty = classifier.classify([]);
    expect(planWeapon([], empty)).toBeNull();
  });
});

describe('triangle arrowheads', () => {
  it('point at their sharpest corner', () => {
    const tri = polygon([vec(120, 380), vec(400, 256), vec(120, 130), vec(120, 380)]);
    const p = plan(asDrawing(tri));
    expect(p.archetype).toBe('arrowhead');
    // The sharp tip is to the right of the centre.
    expect(Math.abs(p.forward)).toBeLessThan(0.4);
  });
});
