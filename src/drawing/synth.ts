/**
 * Seeded generator of "human-like" drawings.
 *
 * Used to produce the classifier's test fixtures and $P templates, and later the
 * AI's weapon library. Each shape is built from an ideal parametric curve, then
 * made imperfect the way hands are: random rotation and size, low-frequency
 * wobble, high-frequency jitter, closure gaps or overshoot, and uneven pointer
 * sampling (slow at the ends, fast in the middle).
 *
 * Everything is deterministic for a given seed.
 */
import { DRAW_CANVAS_SIZE, type Drawing, type Point, type TimedPoint } from './types';
import { TAU, dist, pathLength } from './geometry';

export type Rng = () => number;

/** mulberry32: tiny, fast, good-enough seeded PRNG. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();
const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;

export const SYNTH_SHAPES = [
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
export type SynthShape = (typeof SYNTH_SHAPES)[number];

export interface SynthOptions {
  /** 0 = clean, 1 = very messy. */
  readonly messiness?: number;
}

/** Generate one drawing of the given shape. */
export function synthesize(shape: SynthShape, rng: Rng, options: SynthOptions = {}): Drawing {
  const messiness = options.messiness ?? 0.4;
  const paths = BUILDERS[shape](rng);
  const angle = rng() * TAU;
  const center = {
    x: DRAW_CANVAS_SIZE / 2 + range(rng, -30, 30),
    y: DRAW_CANVAS_SIZE / 2 + range(rng, -30, 30),
  };
  let clock = 0;
  return paths.map((path) => {
    const placed = path.map((p) => rotateAbout(p, angle, center));
    const wobbly = addHandNoise(placed, rng, messiness);
    const stroke = sampleLikeAPointer(wobbly, rng, clock);
    clock = (stroke[stroke.length - 1]?.t ?? clock) + range(rng, 120, 300);
    return stroke;
  });
}

// ---------------------------------------------------------------------------
// Ideal shapes, centred on the origin, in canvas units
// ---------------------------------------------------------------------------

type Builder = (rng: Rng) => Point[][];

function curve(steps: number, f: (u: number) => Point): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => f(i / steps));
}

function polyline(vertices: readonly Point[], stepsPerEdge = 24): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i]!;
    const b = vertices[i + 1]!;
    for (let s = 0; s < stepsPerEdge; s++) {
      const u = s / stepsPerEdge;
      out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
    }
  }
  out.push(vertices[vertices.length - 1]!);
  return out;
}

function straightLine(rng: Rng, length: number): Point[] {
  const bow = range(rng, -0.04, 0.04) * length;
  return curve(60, (u) => ({ x: (u - 0.5) * length, y: Math.sin(u * Math.PI) * bow }));
}

/** Closed loop with a closure error: `turns` slightly under or over 1. */
function ellipse(rng: Rng, rx: number, ry: number, turns = range(rng, 0.93, 1.1)): Point[] {
  const start = rng() * TAU;
  const dir = rng() < 0.5 ? 1 : -1;
  return curve(90, (u) => {
    const a = start + dir * u * turns * TAU;
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
  });
}

function closedPolygon(rng: Rng, vertices: Point[]): Point[] {
  const shift = Math.floor(rng() * vertices.length);
  const ordered = [...vertices.slice(shift), ...vertices.slice(0, shift)];
  if (rng() < 0.5) ordered.reverse();
  const closing = ordered[0]!;
  // Overshoot slightly past (or stop just short of) the starting corner.
  const next = ordered[1]!;
  const over = range(rng, -0.05, 0.08);
  const end =
    over >= 0
      ? { x: closing.x + (next.x - closing.x) * over, y: closing.y + (next.y - closing.y) * over }
      : { x: closing.x + (ordered.at(-1)!.x - closing.x) * -over, y: closing.y + (ordered.at(-1)!.y - closing.y) * -over };
  return polyline([...ordered, end]);
}

const BUILDERS: Record<SynthShape, Builder> = {
  spear: (rng) => [straightLine(rng, range(rng, 270, 420))],
  dagger: (rng) => [straightLine(rng, range(rng, 70, 140))],
  shield: (rng) => {
    const r = range(rng, 55, 130);
    return [ellipse(rng, r, r * range(rng, 0.75, 1))];
  },
  lightning: (rng) => {
    const segments = Math.floor(range(rng, 3, 7));
    const seg = range(rng, 45, 85);
    const swing = range(rng, 0.5, 0.85);
    const vertices: Point[] = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i <= segments; i++) {
      vertices.push({ x, y });
      const side = i % 2 === 0 ? 1 : -1;
      x += seg * Math.cos(swing) * 0.9;
      y += side * seg * Math.sin(swing) * 1.6;
    }
    return [centre(polyline(vertices, 16))];
  },
  whirlwind: (rng) => {
    const turns = range(rng, 2, 3.4);
    const r0 = range(rng, 6, 18);
    const r1 = range(rng, 80, 130);
    const outward = rng() < 0.5;
    const dir = rng() < 0.5 ? 1 : -1;
    return [
      curve(160, (u) => {
        const t = outward ? u : 1 - u;
        const a = dir * t * turns * TAU;
        const r = r0 + (r1 - r0) * t;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r };
      }),
    ];
  },
  whip: (rng) => {
    const length = range(rng, 240, 400);
    const periods = range(rng, 2, 3.5);
    // Keep amplitude/wavelength in the range people draw a "wavy line" with.
    const amp = (length / periods) * range(rng, 0.12, 0.28);
    const phase = rng() < 0.5 ? 0 : Math.PI;
    return [curve(120, (u) => ({ x: (u - 0.5) * length, y: Math.sin(u * periods * TAU + phase) * amp }))];
  },
  arrowhead: (rng) => {
    const size = range(rng, 90, 190);
    const tip = range(rng, 0.8, 1.25);
    const skew = range(rng, -0.2, 0.2) * size;
    return [
      closedPolygon(rng, [
        { x: skew, y: -size * 0.6 * tip },
        { x: size * 0.5, y: size * 0.35 },
        { x: -size * 0.5, y: size * 0.35 },
      ]),
    ];
  },
  hammer: (rng) => {
    const variant = pick(rng, ['box', 'blob', 'box'] as const);
    if (variant === 'box') {
      const w = range(rng, 140, 230);
      const h = range(rng, 70, 130);
      return [
        closedPolygon(rng, [
          { x: -w / 2, y: -h / 2 },
          { x: w / 2, y: -h / 2 },
          { x: w / 2, y: h / 2 },
          { x: -w / 2, y: h / 2 },
        ]),
      ];
    }
    // Lumpy closed blob: a squashed circle with a few bulges.
    const r = range(rng, 70, 120);
    const lumps = Math.floor(range(rng, 3, 6));
    const lumpPhase = rng() * TAU;
    const squash = range(rng, 0.45, 0.6);
    const start = rng() * TAU;
    const turns = range(rng, 0.95, 1.08);
    return [
      curve(100, (u) => {
        const a = start + u * turns * TAU;
        const rr = r * (1 + 0.22 * Math.sin(lumps * a + lumpPhase));
        return { x: Math.cos(a) * rr, y: Math.sin(a) * rr * squash };
      }),
    ];
  },
  mace: (rng) => {
    const stick = range(rng, 170, 280);
    const ballR = range(rng, 32, 55);
    const stickPath = straightLine(rng, stick);
    const tip = stickPath[stickPath.length - 1]!;
    if (rng() < 0.5) {
      // Two strokes: the handle, then a ball around its tip.
      const cx = tip.x + ballR * 0.8;
      return [stickPath, ellipse(rng, ballR, ballR * range(rng, 0.85, 1)).map((p) => ({ x: p.x + cx, y: p.y + tip.y }))];
    }
    // One stroke: up the handle, then loop around and close back at the tip.
    const dir = rng() < 0.5 ? 1 : -1;
    const turns = range(rng, 0.95, 1.1);
    const loop = curve(70, (u) => {
      const a = Math.PI + dir * u * turns * TAU;
      return { x: tip.x + ballR + Math.cos(a) * ballR, y: tip.y + Math.sin(a) * ballR };
    });
    return [[...stickPath, ...loop.slice(1)]];
  },
  wild: (rng) => {
    const kind = pick(rng, ['L', 'S', 'J', 'C', 'seven', 'hook'] as const);
    const s = range(rng, 90, 170);
    switch (kind) {
      case 'L':
        return [polyline([{ x: 0, y: -s }, { x: 0, y: 0 }, { x: s * range(rng, 0.5, 0.9), y: 0 }])];
      case 'seven':
        return [polyline([{ x: -s / 2, y: -s / 2 }, { x: s / 2, y: -s / 2 }, { x: -s * 0.1, y: s * 0.7 }])];
      case 'S':
        // One full sine period stood on end: a single inflection, unlike a whip.
        return [curve(80, (u) => ({ x: -Math.sin(u * TAU) * s * 0.4, y: (u - 0.5) * s * 1.2 }))];
      case 'J':
        return [[
          ...curve(30, (u) => ({ x: s * 0.2, y: -s * 0.8 + u * s * 1.1 })),
          ...curve(40, (u) => {
            const a = u * Math.PI;
            return { x: Math.cos(a) * s * 0.2, y: s * 0.3 + Math.sin(a) * s * 0.25 };
          }),
        ]];
      case 'C': {
        const span = Math.PI * range(rng, 1.1, 1.35);
        return [curve(70, (u) => {
          const a = Math.PI * 0.3 + u * span;
          return { x: Math.cos(a) * s * 0.6, y: Math.sin(a) * s * 0.6 };
        })];
      }
      case 'hook':
        return [[
          ...curve(30, (u) => ({ x: -s * 0.6 + u * s * 1.2, y: 0 })),
          ...curve(30, (u) => {
            const a = -Math.PI / 2 + u * Math.PI * 0.9;
            return { x: s * 0.6 + Math.cos(a) * s * 0.3, y: s * 0.3 + Math.sin(a) * s * 0.3 };
          }),
        ]];
    }
  },
};

function centre(points: Point[]): Point[] {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  x /= points.length;
  y /= points.length;
  return points.map((p) => ({ x: p.x - x, y: p.y - y }));
}

// ---------------------------------------------------------------------------
// Imperfection
// ---------------------------------------------------------------------------

function rotateAbout(p: Point, angle: number, offset: Point): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: offset.x + p.x * c - p.y * s, y: offset.y + p.x * s + p.y * c };
}

/** Displace points along the path normal by low-frequency wobble plus a bit of jitter. */
function addHandNoise(points: Point[], rng: Rng, messiness: number): Point[] {
  const length = pathLength(points);
  const wobbleAmp = messiness * Math.min(10, length * 0.025);
  const jitterAmp = messiness * 1.2;
  const waves = Array.from({ length: 3 }, () => ({
    freq: range(rng, 0.5, 3),
    phase: rng() * TAU,
    amp: range(rng, 0.3, 1) * wobbleAmp,
  }));
  let travelled = 0;
  return points.map((p, i) => {
    if (i > 0) travelled += dist(points[i - 1]!, p);
    // A wide tangent window keeps the normal from flipping at sharp corners
    // (which would tie little knots into the path).
    const prev = points[Math.max(0, i - 8)]!;
    const next = points[Math.min(points.length - 1, i + 8)]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    const u = length > 0 ? travelled / length : 0;
    let offset = 0;
    for (const w of waves) offset += Math.sin(u * w.freq * TAU + w.phase) * w.amp;
    return {
      x: p.x + nx * offset + (rng() - 0.5) * jitterAmp,
      y: p.y + ny * offset + (rng() - 0.5) * jitterAmp,
    };
  });
}

/**
 * Re-sample the path the way a pointer would report it: one sample every
 * ~8 ms, with the pen moving slowly at the start and end of the stroke.
 */
function sampleLikeAPointer(points: Point[], rng: Rng, startTime: number): TimedPoint[] {
  const total = pathLength(points);
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1]! + dist(points[i - 1]!, points[i]!));
  const speed = range(rng, 0.6, 1.6); // canvas units per ms at full speed
  // Hands slow down where the path bends (the "two-thirds power law"), so
  // corners get dense samples instead of being cut off.
  const bend = points.map((p, i) => {
    const a = points[Math.max(0, i - 2)]!;
    const b = points[Math.min(points.length - 1, i + 2)]!;
    const v1 = { x: p.x - a.x, y: p.y - a.y };
    const v2 = { x: b.x - p.x, y: b.y - p.y };
    if (Math.hypot(v1.x, v1.y) === 0 || Math.hypot(v2.x, v2.y) === 0) return 0;
    return Math.abs(Math.atan2(v1.x * v2.y - v1.y * v2.x, v1.x * v2.x + v1.y * v2.y));
  });
  const out: TimedPoint[] = [];
  let s = 0;
  let t = startTime;
  let seg = 0;
  while (s < total) {
    while (seg < points.length - 2 && cumulative[seg + 1]! < s) seg++;
    const a = points[seg]!;
    const b = points[seg + 1]!;
    const segLen = cumulative[seg + 1]! - cumulative[seg]! || 1;
    const f = (s - cumulative[seg]!) / segLen;
    out.push({
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      t: Math.round(t),
      pressure: 0.35 + 0.3 * Math.sin((s / total) * Math.PI),
    });
    const u = s / total;
    const slowdown = 1 / (1 + 4 * Math.max(bend[seg]!, bend[seg + 1]!));
    const v = speed * (0.25 + Math.sin(u * Math.PI)) * slowdown * range(rng, 0.8, 1.2);
    s += Math.max(0.8, v * 8);
    t += 8;
  }
  const last = points[points.length - 1]!;
  out.push({ x: last.x, y: last.y, t: Math.round(t), pressure: 0.35 });
  return out;
}
