/**
 * The Lab: draw anything and watch the pipeline work live. Classification
 * runs at most once per animation frame while you draw, and again when the
 * stroke ends.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StrokeRecorder } from '../../drawing/capture';
import type { Classification } from '../../drawing/classifier';
import { createRng, synthesize, SYNTH_SHAPES } from '../../drawing/synth';
import { defaultClassifier } from '../../drawing/templates';
import { ARCHETYPE_INFO } from '../../config/archetypes';
import { DrawingPad, type PadChange } from '../pad/DrawingPad';
import { FeatureTable } from './FeatureTable';
import { FixtureRecorder } from './FixtureRecorder';
import { ResultPanel } from './ResultPanel';
import type { OverlayOptions } from '../pad/renderPad';

const OVERLAY_LABELS: Record<keyof OverlayOptions, string> = {
  raw: 'Raw samples',
  resampled: 'Resampled',
  simplified: 'RDP outline',
  features: 'Corners & centre',
};

export function ClassifierLab() {
  const recorder = useMemo(() => new StrokeRecorder(), []);
  const classifier = useMemo(() => defaultClassifier(), []);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Classification | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [overlays, setOverlays] = useState<OverlayOptions>({
    raw: false,
    resampled: false,
    simplified: false,
    features: true,
  });
  const frame = useRef(0);
  const exampleRng = useRef(createRng(Date.now()));

  const analyse = useCallback(() => {
    frame.current = 0;
    const strokes = recorder.current ? [...recorder.strokes, recorder.current] : recorder.strokes;
    setResult(strokes.length > 0 ? classifier.classify(strokes) : null);
    setDrawing(recorder.isDrawing);
    setRevision((r) => r + 1);
  }, [recorder, classifier]);

  const onChange = useCallback(
    (kind: PadChange) => {
      if (kind === 'commit') {
        cancelAnimationFrame(frame.current);
        analyse();
        return;
      }
      // Repaint the ink immediately; classify at most once per frame.
      setRevision((r) => r + 1);
      if (!frame.current) frame.current = requestAnimationFrame(analyse);
    },
    [analyse],
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const undo = useCallback(() => {
    recorder.undo();
    analyse();
  }, [recorder, analyse]);

  const clear = useCallback(() => {
    recorder.clear();
    analyse();
  }, [recorder, analyse]);

  const example = () => {
    const rng = exampleRng.current;
    const shape = SYNTH_SHAPES[Math.floor(rng() * SYNTH_SHAPES.length)]!;
    recorder.load(synthesize(shape, rng, { messiness: 0.2 + 0.6 * rng() }));
    analyse();
  };

  // Keyboard: Ctrl/Cmd+Z undo, Delete clears.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if (e.key === 'Delete') {
        clear();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, clear]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:pl-20">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <h1 className="font-display text-5xl -rotate-2 text-ink">INKFIGHT</h1>
        <p className="font-display text-2xl text-vermilion">shape lab</p>
        <p className="w-full text-sm text-ink-soft sm:ml-auto sm:w-auto">
          Draw on the page. The pipeline cleans the stroke, measures its geometry and names the weapon live.
        </p>
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <div className="paper-card mx-auto max-w-[560px] rotate-[-0.6deg] p-2">
            <div className="tape -top-3 left-8 rotate-[-6deg]" aria-hidden />
            <div className="tape -top-3 right-8 rotate-[5deg]" aria-hidden />
            <DrawingPad recorder={recorder} revision={revision} analysis={result} overlays={overlays} onChange={onChange} />
          </div>

          <div className="mx-auto flex max-w-[560px] flex-wrap items-center gap-2">
            <button type="button" onClick={undo} className="btn">
              Undo
            </button>
            <button type="button" onClick={clear} className="btn">
              Clear
            </button>
            <button type="button" onClick={example} className="btn" title="Load a generated example drawing">
              Example
            </button>
            <span className="ml-auto text-xs text-ink-soft tabular-nums">ink used: {Math.round(recorder.inkUsed)} px</span>
          </div>

          <fieldset className="mx-auto flex max-w-[560px] flex-wrap gap-x-4 gap-y-1 text-sm">
            <legend className="sr-only">Debug overlays</legend>
            {(Object.keys(OVERLAY_LABELS) as Array<keyof OverlayOptions>).map((key) => (
              <label key={key} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={overlays[key]}
                  onChange={(e) => setOverlays({ ...overlays, [key]: e.target.checked })}
                  className="accent-ink"
                />
                {OVERLAY_LABELS[key]}
              </label>
            ))}
          </fieldset>

          <FeatureTable result={result} />
        </div>

        <aside className="space-y-4">
          <ResultPanel result={result} drawing={drawing} />
          <FixtureRecorder drawing={recorder.strokes} suggested={result?.archetype ?? null} />
          <details className="paper-card p-4 text-sm">
            <summary className="cursor-pointer font-display text-lg">What can I draw?</summary>
            <ul className="mt-2 space-y-1">
              {Object.values(ARCHETYPE_INFO).map((a) => (
                <li key={a.name}>
                  <strong>{a.name}:</strong> {a.drawHint.toLowerCase()}
                </li>
              ))}
            </ul>
          </details>
        </aside>
      </div>
    </div>
  );
}
