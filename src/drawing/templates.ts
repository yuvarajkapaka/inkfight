/** Loads the bundled $P templates and builds the default classifier. */
import type { ShapeFamily } from './archetypes';
import { Classifier, type FamilyTemplate } from './classifier';
import { normalizeCloud } from './pdollar';
import rawTemplates from './data/templates.json';

interface RawTemplate {
  readonly family: ShapeFamily;
  readonly strokes: ReadonlyArray<ReadonlyArray<readonly [number, number] | readonly number[]>>;
}

export function loadTemplates(raw: readonly RawTemplate[] = rawTemplates as RawTemplate[]): FamilyTemplate[] {
  return raw.map((t) => ({
    label: t.family,
    cloud: normalizeCloud(t.strokes.map((s) => s.map(([x, y]) => ({ x: x!, y: y! })))),
  }));
}

let shared: Classifier | null = null;

/** Lazily-built classifier using the bundled templates. */
export function defaultClassifier(): Classifier {
  shared ??= new Classifier(loadTemplates());
  return shared;
}
