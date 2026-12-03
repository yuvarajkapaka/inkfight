/**
 * Core data types for the drawing pipeline.
 *
 * Everything in `src/drawing` is pure and framework-free: it never touches the
 * DOM, Phaser or Matter. That keeps the pipeline unit-testable and lets the AI
 * (and later the network layer) feed strokes through exactly the same code
 * path as a human player.
 *
 * Coordinates are in "canvas units": the draw canvas is a fixed logical
 * 512×512 square (see DRAW_CANVAS_SIZE), whatever its on-screen size is.
 * Absolute thresholds (e.g. spear vs dagger length) are expressed in these units.
 */

export const DRAW_CANVAS_SIZE = 512;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A raw pointer sample: position, time (ms) and pressure (0..1). */
export interface TimedPoint extends Point {
  readonly t: number;
  readonly pressure: number;
}

/** One continuous pen-down → pen-up gesture. */
export type Stroke = readonly TimedPoint[];

/** Any ordered sequence of points (cleaned strokes, simplified outlines…). */
export type Polyline = readonly Point[];

/** A drawn item: one or more strokes (e.g. a mace = stick + ball). */
export type Drawing = readonly Stroke[];

export interface BBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
