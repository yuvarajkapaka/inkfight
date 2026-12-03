# INKFIGHT

A 2D physics fighter where your drawings become your weapons. Sketch a spear, a shield or a spiral; the game reads the geometry of your stroke and turns it into a real physics object with matching powers.

> Work in progress. Built in stages; see [Status](#status).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (the shape lab)
npm test           # unit tests (Vitest)
npm run build      # type-check + static build into dist/
```

## The drawing pipeline

Everything in `src/drawing/` is pure TypeScript with no DOM, Phaser or Matter, so it is fully unit-tested, and the AI's pre-drawn weapons go through exactly the same code as yours.

```
pointer events ─▶ capture ─▶ cleanup ─▶ features ─▶ classifier ─▶ archetype + confidence
 (mouse/touch/    StrokeRecorder  dedupe       length, closure,   fuzzy rules ⊕ $P
  stylus+pressure)                resample     corners, curvature, template match
                                  smooth, RDP  symmetry, loops…
```

| Stage | File | What it does |
|---|---|---|
| Capture | `capture.ts` | Pointer samples → timed strokes; undo, clear, ink budget |
| Clean-up | `cleanup.ts` | Dedupe → even resampling → moving average → Ramer–Douglas–Peucker |
| Features | `features.ts` | The geometric fingerprint (below) |
| Recognizer | `pdollar.ts` | $P point-cloud recognizer (Vatavu et al. 2012) plus principal-axis alignment for rotation invariance |
| Classifier | `classifier.ts` | Fuses rule scores (65%) with $P similarity (35%), maps shape family → archetype |

**Features:** length, bounding box, aspect ratio, PCA elongation, closure gap and closedness (tolerant of overshoot), sharp corners (narrow-window turning that is *concentrated*, which tells a zigzag's corners from a wave's crests), alternating corners, total/signed turning and windings, curvature variance, curvature flips (between ≥ 30° lobes, so hand tremor doesn't count), straightness, mirror symmetry, self-intersections, end loops (single-stroke maces), area, circularity, fill ratio against the tightest rectangle, radial deviation and radial trend (circle vs spiral).

| Shape drawn | Archetype |
|---|---|
| Long straight line | Spear |
| Short straight line | Dagger |
| Circle / closed oval | Shield |
| Zigzag | Lightning |
| Spiral | Whirlwind |
| Wavy line | Whip |
| Triangle | Arrowhead |
| Closed blob / box | Hammer |
| Line + circle at the end | Mace |
| Anything else | Wild object |

Confidence is the fused score, so a clean circle makes a better shield than a wobbly one, but a wobbly one is still a shield.

## Test data

`tests/fixtures/drawings/*.json` holds 12 drawings per archetype. They are **synthetic**: produced by `src/drawing/synth.ts`, a seeded generator that imitates hands (random rotation and size, wobble, jitter, closure gaps and overshoot, slowing down at corners). Templates and fixtures use different seeds, and a test checks accuracy on a third, unseen seed.

Real drawings are messier. In the lab, use **Record test drawings** to label and save your own; downloaded `*.recorded.json` files dropped into `tests/fixtures/drawings/` are picked up by the tests automatically. `npm run gen:fixtures` regenerates the synthetic files only.

`npx tsx scripts/evaluate-classifier.ts --verbose` prints a confusion matrix for tuning.

## Status

1. ✅ Drawing capture, clean-up, feature extraction and tests
2. ✅ Classifier, fixture set and the live shape lab
3. ⬜ Stroke → Matter.js body on a dummy fighter
4. ⬜ Fighters, controls, HP, local 1v1
5. ⬜ Archetype special abilities
6. ⬜ Draw phase, reveal, rounds
7. ⬜ AI opponent
8. ⬜ Art, animation, sound, juice
9. ⬜ Accessibility, polish, full README
