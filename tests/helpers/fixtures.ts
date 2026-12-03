/** Loads every drawing fixture (synthetic and recorded) from tests/fixtures/drawings. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ArchetypeId } from '../../src/drawing/archetypes';
import type { Drawing } from '../../src/drawing/types';

export interface FixtureSample {
  readonly id: string;
  readonly archetype: ArchetypeId;
  readonly source: string;
  readonly drawing: Drawing;
}

interface FixtureFile {
  archetype: ArchetypeId;
  samples: Array<{ id: string; source: string; strokes: number[][][] }>;
}

export const FIXTURE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/drawings');

export function loadFixtures(dir = FIXTURE_DIR): FixtureSample[] {
  const out: FixtureSample[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(readFileSync(resolve(dir, file), 'utf8')) as FixtureFile;
    for (const s of data.samples) {
      out.push({
        id: s.id,
        archetype: data.archetype,
        source: s.source,
        drawing: s.strokes.map((stroke) =>
          stroke.map(([x, y, t = 0, pressure = 0.5]) => ({ x: x!, y: y!, t, pressure })),
        ),
      });
    }
  }
  return out;
}
