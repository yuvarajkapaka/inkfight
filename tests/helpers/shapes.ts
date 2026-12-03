/** Ideal (noise-free) shapes for precise feature tests. */
import type { Point } from '../../src/drawing/types';

const TAU = Math.PI * 2;

export function line(from: Point, to: Point, steps = 50): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
  }));
}

export function circle(cx: number, cy: number, r: number, turns = 1, steps = 120, startAngle = 0): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = startAngle + (i / steps) * turns * TAU;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

/** Polyline through the vertices, densely sampled. Pass the first vertex again to close it. */
export function polygon(vertices: readonly Point[], stepsPerEdge = 30): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i]!;
    const b = vertices[i + 1]!;
    for (let s = 0; s < stepsPerEdge; s++) {
      out.push({ x: a.x + ((b.x - a.x) * s) / stepsPerEdge, y: a.y + ((b.y - a.y) * s) / stepsPerEdge });
    }
  }
  out.push(vertices[vertices.length - 1]!);
  return out;
}

export function zigzag(segments: number, width: number, height: number): Point[] {
  const vertices = Array.from({ length: segments + 1 }, (_, i) => ({
    x: (i / segments) * width,
    y: i % 2 === 0 ? 0 : height,
  }));
  return polygon(vertices, 20);
}

export function spiral(turns: number, r0: number, r1: number, steps = 300): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const a = u * turns * TAU;
    const r = r0 + (r1 - r0) * u;
    return { x: 256 + Math.cos(a) * r, y: 256 + Math.sin(a) * r };
  });
}

export function wave(periods: number, length: number, amplitude: number, steps = 200): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    return { x: 50 + u * length, y: 256 + Math.sin(u * periods * TAU) * amplitude };
  });
}

/** Figure eight drawn from the top of one lobe, stopping short of closing: one self-crossing. */
export function figureEight(size: number, steps = 200): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI / 2 + (i / steps) * TAU * 0.9;
    return { x: 256 + Math.sin(a) * size, y: 256 + Math.sin(a) * Math.cos(a) * size };
  });
}

export function rotate(points: readonly Point[], angle: number, about: Point = { x: 256, y: 256 }): Point[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return points.map((p) => {
    const dx = p.x - about.x;
    const dy = p.y - about.y;
    return { x: about.x + dx * c - dy * s, y: about.y + dx * s + dy * c };
  });
}
