# INKFIGHT

A 2D physics fighter where your drawings become your weapons. Sketch a spear, a shield or a spiral; the game reads the geometry of your stroke and turns it into a real physics object with matching powers.

> Work in progress. Built in stages; see [Status](#status).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173: shape lab; #/sandbox for the physics sandbox
npm test           # unit tests (Vitest)
npm run build      # type-check + static build into dist/
```

## The drawing pipeline

Everything in `src/drawing/` is pure TypeScript with no DOM, Phaser or Matter, so it is fully unit-tested, and the AI's pre-drawn weapons go through exactly the same code as yours.

```
pointer events ─▶ capture ─▶ cleanup ─▶ features ─▶ classifier ─▶ archetype + confidence
 (mouse/touch/    StrokeRecorder  dedupe       length, closure,   fuzzy rules ⊕ $P
  stylus+pressure)                resample     corners, curvature, template match
                                  smooth, RDP  symmetry, loops…          │
                                                                         ▼
        Matter bodies ◀─ spawnWeapon ◀─ weapon plan ◀─ recipe (config/archetypes.ts)
        + hand joint      (true inertia)  convex pieces, joints,
        + aim torque                      grip, forward, ink skin
```

| Stage | File | What it does |
|---|---|---|
| Capture | `capture.ts` | Pointer samples → timed strokes; undo, clear, ink budget |
| Clean-up | `cleanup.ts` | Dedupe → even resampling → moving average → Ramer–Douglas–Peucker |
| Features | `features.ts` | The geometric fingerprint (below) |
| Ink | `ink.ts` | Ink cost: stroke length plus an area surcharge for closed shapes |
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

## From stroke to physics body

`src/physics/` turns a classified drawing into Matter.js bodies in two stages, so the interesting part is testable without an engine:

1. **Plan** (`weaponPlan.ts`, pure). Each archetype has a data-driven *body recipe* in `src/config/archetypes.ts`:
   - **rigid** (most weapons): open strokes become overlapping thick rectangles along the RDP-simplified line; closed strokes are split into convex pieces with poly-decomp (falling back to the convex hull if a wobbly outline crosses itself). Extra strokes join the same compound body.
   - **rope** (whip): a short rigid handle, then a chain of ~14 px links following the drawn curve.
   - **flail** (mace): handle + chain from the stick, and a solid head from the loop. Works for one stroke (stick then loop) or two strokes in either order.
   - **Grip:** where the pen first touched down ("you draw a weapon from the hilt"; spears are held 12% in), the centre of mass (shields, arrowheads), or the end of an implied handle the game adds to hammer heads.
   - **Forward:** the direction that points at the enemy: towards the farthest point, across a shield's long axis, or towards an arrowhead's sharpest corner.
   - **Skin:** every ink point is pinned to the body it rides on, so what you see is your drawing, bending with the chain.
2. **Spawn** (`weaponBody.ts`): pieces become Matter parts in compound bodies, links are joined by pin constraints, and the grip is pinned to the fighter's hand (`wield.ts`).

**Mass is proportional to ink.** Ink is stroke length; closed shapes also pay for their area (`drawing/ink.ts`), because they become solids. The same function will drive the ink meter, so a big shield costs ink *and* swings slowly. A spear's far quarter is denser ("heavy at the tip"), and a mace chain is iron (4× density). The centre of mass comes from the real shape, so a lopsided drawing hangs and swings lopsided.

**Stats** (`weaponStats.ts`): reach = farthest point from the grip; weight = mass; speed = inverse of the moment of inertia about the grip. They're shown as 1–10 ratings ("Reach 8 · Weight 6 · Speed 3"). Drawing quality (confidence) scales damage and durability between ×0.8 and ×1.2.

**Damage** (`impact.ts`): the weapon's *effective mass* at the contact point × closing speed along the contact normal × the archetype's damage modifier. A hammer's head lands with nearly its whole mass; the end of a long light pole with much less.

### Physics design decisions

- **Matter's compound inertia is wrong for weapons.** Matter sums each part's own inertia without the parallel-axis term, so a spear made of six segments would spin about as easily as one segment (a test shows it's under 1/20 of the true value). We compute exact mass properties from the plan and set every body's inertia ourselves.
- **…but Matter's joint solver needs a floor.** Its position-based pin joint over-rotates and explodes when a body's inertia is below m·r² about the joint (measured: unstable at 0.8, stable from 1.0). Matter hides this by multiplying *every* inertia by 4. We keep the true inertia and only raise it to 1.2·m·r² where a joint needs it, so long and lopsided weapons stay honestly slow.
- **Aiming is a torque, not a setter.** A critically damped PD controller (in acceleration terms, with gravity compensation) is capped by the arm's strength. A dagger reaches a new angle in ~150 ms, a spear ~175 ms, a hammer ~800 ms. Nothing in the code says "hammers are slow": it falls out of their inertia.
- **Fixed timestep.** Physics advances in 60 Hz steps from an accumulator (`fixedStep.ts`), independent of the display rate, with a cap so a slow frame can't snowball. A test replays a run twice and expects bit-identical results, which online play will need later.
- **One Matter, injected.** The physics code takes the Matter API as a parameter: Phaser's `scene.matter` in the game, and Phaser's bundled Matter loaded headless in the tests. So the tests exercise the same engine version the game runs.

## Test data

`tests/fixtures/drawings/*.json` holds 12 drawings per archetype. They are **synthetic**: produced by `src/drawing/synth.ts`, a seeded generator that imitates hands (random rotation and size, wobble, jitter, closure gaps and overshoot, slowing down at corners). Templates and fixtures use different seeds, and a test checks accuracy on a third, unseen seed.

Real drawings are messier. In the lab, use **Record test drawings** to label and save your own; downloaded `*.recorded.json` files dropped into `tests/fixtures/drawings/` are picked up by the tests automatically. `npm run gen:fixtures` regenerates the synthetic files only.

`npx tsx scripts/evaluate-classifier.ts --verbose` prints a confusion matrix for tuning.

## Sandbox

Open `#/sandbox` (the **Sandbox** tab). Draw on the pad; when you lift the pen the drawing goes through the whole pipeline and appears in the dummy fighter's hand, with its stats card. Click the arena to give it keyboard focus:

| Input | Action |
|---|---|
| A / D or ← / → | Move |
| W / ↑ / Space | Jump |
| Mouse | Aim the weapon |
| R | Reset positions |
| ` | Physics debug overlay: collision parts, centres of mass, joints, grip, inertia, aim error |

Hit the training dummy or the punching bag to see impact damage. *Example…* loads a generated drawing of any archetype.

## Status

1. ✅ Drawing capture, clean-up, feature extraction and tests
2. ✅ Classifier, fixture set and the live shape lab
3. ✅ Stroke → Matter.js body on a dummy fighter (sandbox)
4. ⬜ Fighters, controls, HP, local 1v1
5. ⬜ Archetype special abilities
6. ⬜ Draw phase, reveal, rounds
7. ⬜ AI opponent
8. ⬜ Art, animation, sound, juice
9. ⬜ Accessibility, polish, full README
