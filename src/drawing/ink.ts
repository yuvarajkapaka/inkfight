/**
 * Ink accounting. Ink is measured in drawing-canvas pixels of stroke length;
 * closed shapes also pay for the area they enclose, because the game fills
 * them in as solids. Without that, one big circle would be a free wall.
 *
 * The same numbers drive mass (src/physics), so "mass is proportional to ink".
 */
import type { DrawingFeatures, StrokeFeatures } from './features';

/** Extra ink per square canvas pixel enclosed by a closed shape. */
export const FILL_COST_PER_AREA = 0.025;

export interface InkCost {
  /** Stroke length, canvas px. */
  readonly line: number;
  /** Area surcharge for closed shapes, in ink px. */
  readonly fill: number;
  readonly total: number;
}

/** Ink for one stroke; `filled` says whether it becomes a solid. */
export function strokeInk(f: StrokeFeatures, filled: boolean): InkCost {
  const fill = filled ? f.area * FILL_COST_PER_AREA : 0;
  return { line: f.length, fill, total: f.length + fill };
}

/** Ink for a whole drawing; strokes count as filled when they are closed. */
export function drawingInk(d: DrawingFeatures): InkCost {
  let line = 0;
  let fill = 0;
  for (const s of d.strokes) {
    const c = strokeInk(s, s.isClosed);
    line += c.line;
    fill += c.fill;
  }
  return { line, fill, total: line + fill };
}
