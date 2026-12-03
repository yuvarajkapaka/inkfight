/**
 * Practice sandbox: draw on the pad, and the drawing goes through the whole
 * pipeline (classify → plan → Matter bodies) into the fighter's hand.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StrokeRecorder } from '../../drawing/capture';
import { createRng, synthesize, SYNTH_SHAPES, type SynthShape } from '../../drawing/synth';
import { defaultClassifier } from '../../drawing/templates';
import { ARCHETYPE_INFO } from '../../config/archetypes';
import { SandboxBridge, type HitReport } from '../../game/bridge';
import { planWeapon, type WeaponPlan } from '../../physics/weaponPlan';
import { weaponStats, type WeaponStats } from '../../physics/weaponStats';
import { DrawingPad, type PadChange } from '../pad/DrawingPad';
import type { OverlayOptions } from '../pad/renderPad';
import { GameView } from './GameView';
import { WeaponCard } from './WeaponCard';

const NO_OVERLAYS: OverlayOptions = { raw: false, resampled: false, simplified: false, features: false };

export default function SandboxPage() {
  const recorder = useMemo(() => new StrokeRecorder(), []);
  const classifier = useMemo(() => defaultClassifier(), []);
  const bridge = useMemo(() => new SandboxBridge(), []);
  const rng = useRef(createRng(Date.now()));
  const [revision, setRevision] = useState(0);
  const [plan, setPlan] = useState<WeaponPlan | null>(null);
  const [stats, setStats] = useState<WeaponStats | null>(null);
  const [lastHit, setLastHit] = useState<HitReport | null>(null);
  const [bestHit, setBestHit] = useState(0);

  useEffect(
    () =>
      bridge.onHit((hit) => {
        setLastHit(hit);
        setBestHit((best) => Math.max(best, hit.damage));
      }),
    [bridge],
  );

  /** Run the whole pipeline on what's on the pad and arm the fighter. */
  const arm = useCallback(() => {
    const drawing = recorder.strokes;
    const result = drawing.length > 0 ? classifier.classify(drawing) : null;
    const next = result ? planWeapon(drawing, result) : null;
    setPlan(next);
    setStats(next ? weaponStats(next) : null);
    setBestHit(0);
    setLastHit(null);
    bridge.equip(next);
    setRevision((r) => r + 1);
  }, [recorder, classifier, bridge]);

  const onChange = useCallback(
    (kind: PadChange) => {
      setRevision((r) => r + 1);
      if (kind === 'commit') arm();
    },
    [arm],
  );

  const undo = () => {
    recorder.undo();
    arm();
  };
  const clear = () => {
    recorder.clear();
    arm();
  };
  const example = (shape: SynthShape) => {
    recorder.load(synthesize(shape, rng.current, { messiness: 0.3 }));
    arm();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:pl-20">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <h1 className="font-display text-5xl -rotate-2 text-ink">INKFIGHT</h1>
        <p className="font-display text-2xl text-vermilion">sandbox</p>
        <p className="w-full text-sm text-ink-soft sm:ml-auto sm:w-auto">
          Draw a weapon, then click the arena and swing it at the dummy.
        </p>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="paper-card rotate-[-0.6deg] p-2">
            <div className="tape -top-3 left-6 rotate-[-6deg]" aria-hidden />
            <DrawingPad recorder={recorder} revision={revision} analysis={null} overlays={NO_OVERLAYS} onChange={onChange} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={undo} className="btn">
              Undo
            </button>
            <button type="button" onClick={clear} className="btn">
              Clear
            </button>
            <label className="ml-auto text-sm">
              <span className="sr-only">Load an example</span>
              <select
                className="rounded border border-ink/20 bg-white px-2 py-1 text-sm"
                value=""
                onChange={(e) => e.target.value && example(e.target.value as SynthShape)}
              >
                <option value="">Example…</option>
                {SYNTH_SHAPES.map((s) => (
                  <option key={s} value={s}>
                    {ARCHETYPE_INFO[s].name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <WeaponCard plan={plan} stats={stats} lastHit={lastHit} bestHit={bestHit} />
        </aside>

        <section className="space-y-3" aria-label="Arena">
          <div className="paper-card p-1.5">
            <GameView bridge={bridge} />
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-soft">
            <li>
              <kbd className="font-bold text-ink">A</kbd>/<kbd className="font-bold text-ink">D</kbd> move
            </li>
            <li>
              <kbd className="font-bold text-ink">W</kbd> / <kbd className="font-bold text-ink">Space</kbd> jump
            </li>
            <li>mouse aims</li>
            <li>
              <kbd className="font-bold text-ink">R</kbd> reset
            </li>
            <li>
              <kbd className="font-bold text-ink">`</kbd> physics debug
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
