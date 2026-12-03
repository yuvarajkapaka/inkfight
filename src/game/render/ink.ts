/**
 * Drawing helpers for Phaser Graphics in the "ink on paper" style. Step 8
 * adds boiling lines, splatter and the rest; these are the plain strokes.
 */
import type * as Phaser from 'phaser';
import type { Point } from '../../drawing/types';
import type { Body } from '../../physics/matter';
import { localToWorld, type WeaponBody } from '../../physics/weaponBody';

export const PALETTE = {
  paper: 0xf5f0e6,
  rule: 0xc9d6e3,
  margin: 0xe8a0a0,
  p1: 0x1d3557,
  p2: 0xe63946,
  pencil: 0x6b6b6b,
  highlight: 0xffd60a,
  teal: 0x2ec4b6,
} as const;

/** A thick polyline with round joints (Phaser's WebGL lines have none). */
export function inkLine(g: Phaser.GameObjects.Graphics, pts: readonly Point[], width: number, color: number, alpha = 1, closed = false): void {
  if (pts.length < 2) return;
  g.lineStyle(width, color, alpha);
  g.beginPath();
  g.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]!.x, pts[i]!.y);
  if (closed) g.closePath();
  g.strokePath();
  if (width >= 3) {
    g.fillStyle(color, alpha);
    // Every few points is enough to round off joints at this sample spacing.
    for (let i = 0; i < pts.length; i += 3) g.fillCircle(pts[i]!.x, pts[i]!.y, width / 2);
    g.fillCircle(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y, width / 2);
  }
}

/** The weapon's ink, each point carried by its own body. Closed shapes get a light wash. */
export function drawWeapon(g: Phaser.GameObjects.Graphics, weapon: WeaponBody, color: number): void {
  for (const stroke of weapon.skin) {
    const pts = stroke.points.map((p) => localToWorld(weapon.bodies[p.body]!, p));
    if (stroke.closed) {
      g.fillStyle(color, 0.16);
      g.fillPoints(pts, true);
    }
    inkLine(g, pts, stroke.implied ? 4 : 5, color, stroke.implied ? 0.55 : 1, stroke.closed);
  }
}

/** Notebook paper: ruled lines and a margin. Drawn once. */
export function drawPaper(g: Phaser.GameObjects.Graphics, width: number, height: number): void {
  g.fillStyle(PALETTE.paper, 1);
  g.fillRect(0, 0, width, height);
  g.lineStyle(1, PALETTE.rule, 0.7);
  for (let y = 36; y < height; y += 28) g.lineBetween(0, y, width, y);
  g.lineStyle(1.5, PALETTE.margin, 0.8);
  g.lineBetween(64, 0, 64, height);
}

/** Debug overlay: every part's outline, centres of mass and joints. */
export function drawPhysicsDebug(
  g: Phaser.GameObjects.Graphics,
  bodies: readonly Body[],
  constraints: readonly MatterJS.ConstraintType[],
): void {
  for (const body of bodies) {
    const parts = body.parts.length > 1 ? body.parts.slice(1) : body.parts;
    g.lineStyle(1, body.isStatic ? PALETTE.pencil : PALETTE.teal, body.isStatic ? 0.5 : 0.9);
    for (const part of parts) g.strokePoints(part.vertices ?? [], true, true);
    if (!body.isStatic) {
      // Centre of mass.
      g.lineStyle(1.5, PALETTE.p2, 1);
      g.lineBetween(body.position.x - 5, body.position.y, body.position.x + 5, body.position.y);
      g.lineBetween(body.position.x, body.position.y - 5, body.position.x, body.position.y + 5);
    }
  }
  for (const c of constraints) {
    const a = c.bodyA ? { x: c.bodyA.position.x + c.pointA.x, y: c.bodyA.position.y + c.pointA.y } : c.pointA;
    const b = c.bodyB ? { x: c.bodyB.position.x + c.pointB.x, y: c.bodyB.position.y + c.pointB.y } : c.pointB;
    g.lineStyle(1, PALETTE.highlight, 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
    g.fillStyle(PALETTE.highlight, 1);
    g.fillCircle(b.x, b.y, 2.5);
  }
}
