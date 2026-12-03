/**
 * Recognition vocabulary: which shapes the classifier knows and how they map
 * to weapon archetypes. Gameplay data (damage, mass, colours…) lives in
 * `src/config/archetypes.ts`, keyed by the same ids.
 */

export const ARCHETYPES = [
  'spear',
  'dagger',
  'shield',
  'lightning',
  'whirlwind',
  'whip',
  'arrowhead',
  'hammer',
  'mace',
  'wild',
] as const;
export type ArchetypeId = (typeof ARCHETYPES)[number];

/**
 * Shape families are what the geometry actually distinguishes. Spear and
 * dagger are both "line"; length decides between them.
 */
export const SHAPE_FAMILIES = ['line', 'circle', 'zigzag', 'spiral', 'wave', 'triangle', 'blob', 'mace'] as const;
export type ShapeFamily = (typeof SHAPE_FAMILIES)[number];

export const RECOGNITION = {
  /** Weight of the feature rules vs. the $P template match in the fused score. */
  ruleWeight: 0.65,
  /** Below this fused score the drawing becomes a Wild object. */
  wildThreshold: 0.45,
  /** Lines shorter than `spearLength[0]` are daggers, longer than `[1]` spears; blended between. */
  spearLength: [170, 210] as const,
} as const;

export const FAMILY_ARCHETYPE: Record<Exclude<ShapeFamily, 'line'>, ArchetypeId> = {
  circle: 'shield',
  zigzag: 'lightning',
  spiral: 'whirlwind',
  wave: 'whip',
  triangle: 'arrowhead',
  blob: 'hammer',
  mace: 'mace',
};
