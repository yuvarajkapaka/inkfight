/**
 * Headless Matter for physics tests: Phaser's bundled Matter (0.20), loaded
 * directly from its CommonJS sources so no browser is needed.
 */
import { createRequire } from 'node:module';
import type { MatterLib, Body, Composite } from '../../src/physics/matter';
import { FIXED_STEP_MS, SOLVER } from '../../src/config/physics';

type Engine = MatterJS.Engine;

interface HeadlessMatter extends MatterLib {
  readonly Engine: { create(options?: object): Engine; update(engine: Engine, delta?: number): void };
  readonly Events: { on(object: object, name: string, callback: (event: { pairs: MatterJS.IPair[] }) => void): void };
}

export const Matter = createRequire(import.meta.url)('phaser/src/physics/matter-js/CustomMain.js') as HeadlessMatter;

export interface Sim {
  readonly engine: Engine;
  readonly world: Composite;
  readonly floor: Body;
  step(times?: number, before?: () => void): void;
}

/** A world with the game's solver settings and a floor at y = 500. */
export function createSim(): Sim {
  const engine = Matter.Engine.create({ ...SOLVER });
  const world = engine.world as unknown as Composite;
  const floor = Matter.Bodies.rectangle(500, 540, 2000, 80, { isStatic: true, label: 'floor' });
  Matter.Composite.add(world, floor);
  return {
    engine,
    world,
    floor,
    step(times = 1, before) {
      for (let i = 0; i < times; i++) {
        before?.();
        Matter.Engine.update(engine, FIXED_STEP_MS);
      }
    },
  };
}
