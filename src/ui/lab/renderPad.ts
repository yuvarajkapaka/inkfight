/**
 * Canvas rendering for the drawing pad: ink strokes plus optional debug
 * overlays that visualise each pipeline stage.
 */
import { cleanStroke } from '../../drawing/cleanup';
import type { Classification } from '../../drawing/classifier';
import { DRAW_CANVAS_SIZE, type Drawing, type Point, type Stroke } from '../../drawing/types';

export interface OverlayOptions {
  /** Raw pointer samples. */
  readonly raw: boolean;
  /** Evenly resampled, smoothed points. */
  readonly resampled: boolean;
  /** RDP-simplified outline (what physics will use). */
  readonly simplified: boolean;
  /** Corners, centroid, start/end and closure gap. */
  readonly features: boolean;
}

export const INK = '#1D3557';
const RAW = '#E63946';
const RESAMPLED = '#2EC4B6';
const SIMPLIFIED = '#FF9F1C';
const CORNER = '#E63946';
const PAPER = '#FFFDF7';
const RULE = 'rgba(160, 185, 210, 0.45)';

export interface PadScene {
  readonly strokes: Drawing;
  readonly current: Stroke | null;
  readonly analysis: Classification | null;
  readonly overlays: OverlayOptions;
}

export function renderPad(ctx: CanvasRenderingContext2D, scene: PadScene): void {
  const s = DRAW_CANVAS_SIZE;
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  for (let y = 32; y < s; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(s, y + 0.5);
    ctx.stroke();
  }

  for (const stroke of scene.strokes) drawInk(ctx, stroke);
  if (scene.current) drawInk(ctx, scene.current);

  const { overlays } = scene;
  const all = scene.current ? [...scene.strokes, scene.current] : scene.strokes;
  all.forEach((stroke, i) => {
    if (overlays.raw) drawDots(ctx, stroke, RAW, 1.6);
    if (overlays.resampled || overlays.simplified) {
      const clean = cleanStroke(stroke);
      if (overlays.resampled) drawDots(ctx, clean.points, RESAMPLED, 1.8);
      if (overlays.simplified) drawOutline(ctx, clean.simplified, SIMPLIFIED);
    }
    const f = scene.analysis?.features.strokes[i];
    if (overlays.features && f) {
      for (const c of f.corners) ring(ctx, c.point, 7, CORNER, 2);
      cross(ctx, f.centroid, 6, INK);
      ring(ctx, f.start, 4, '#2a9d8f', 2.5);
      dot(ctx, f.end, 3.5, '#2a9d8f');
      if (!f.isClosed && f.closureGap < 120) {
        ctx.setLineDash([4, 4]);
        line(ctx, f.start, f.end, 'rgba(29,53,87,0.45)', 1.5);
        ctx.setLineDash([]);
      }
    }
  });
  ctx.restore();
}

/** Pressure-sensitive ink: wider where the pen pressed harder. */
function drawInk(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  if (stroke.length === 0) return;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (stroke.length === 1) {
    dot(ctx, stroke[0]!, 3, INK);
    return;
  }
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1]!;
    const b = stroke[i]!;
    ctx.lineWidth = 3 + 4 * ((a.pressure + b.pressure) / 2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawDots(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, r: number): void {
  ctx.fillStyle = color;
  for (const p of points) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawOutline(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string): void {
  if (points.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  drawDots(ctx, points, color, 3.5);
}

function ring(ctx: CanvasRenderingContext2D, p: Point, r: number, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, p: Point, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function cross(ctx: CanvasRenderingContext2D, p: Point, r: number, color: string): void {
  line(ctx, { x: p.x - r, y: p.y }, { x: p.x + r, y: p.y }, color, 2);
  line(ctx, { x: p.x, y: p.y - r }, { x: p.x, y: p.y + r }, color, 2);
}

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
