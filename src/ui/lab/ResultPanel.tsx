import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ARCHETYPES, SHAPE_FAMILIES } from '../../drawing/archetypes';
import type { Classification } from '../../drawing/classifier';
import { ARCHETYPE_INFO } from '../../config/archetypes';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function ResultPanel({ result, drawing }: { result: Classification | null; drawing: boolean }) {
  const reduceMotion = useReducedMotion();

  if (!result || result.features.strokeCount === 0) {
    return (
      <div className="sticky-note -rotate-1 p-5">
        <p className="font-display text-2xl">Draw something!</p>
        <p className="mt-2 text-sm text-ink-soft">
          Try a long line, a circle, a zigzag, a spiral, a wavy line, a triangle, a box, or a stick with a ball on the end.
        </p>
      </div>
    );
  }

  const info = ARCHETYPE_INFO[result.archetype];
  const ranked = ARCHETYPES.map((a) => ({ id: a, score: result.scores[a] })).sort((x, y) => y.score - x.score);

  return (
    <div className="space-y-4">
      <div className="sticky-note -rotate-1 overflow-hidden p-5">
        <div className="flex min-h-14 items-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={result.archetype}
              className="font-display text-4xl leading-none text-vermilion"
              // Squash-and-stretch stamp.
              initial={reduceMotion ? { opacity: 0 } : { scale: 1.9, scaleY: 0.5, rotate: -8, opacity: 0 }}
              animate={{ scale: 1, scaleY: 1, rotate: -3, opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={reduceMotion ? { duration: 0.1 } : { type: 'spring', stiffness: 520, damping: 14 }}
            >
              {info.stamp}
            </motion.p>
          </AnimatePresence>
          {drawing && <span className="ml-auto text-xs uppercase tracking-wider text-ink-soft">live</span>}
        </div>
        <p className="mt-2 text-sm">{info.behaviour}</p>
        {result.archetype === 'wild' && (
          <p className="mt-1 text-xs text-ink-soft">
            Closest match: {ARCHETYPE_INFO[result.closest].name} ({pct(result.scores[result.closest])})
          </p>
        )}
        <div className="mt-3">
          <div className="flex justify-between text-xs font-bold uppercase tracking-wider">
            <span>Confidence</span>
            <span>{pct(result.confidence)}</span>
          </div>
          <div className="mt-1 h-3 rounded-full bg-black/10" role="meter" aria-valuenow={Math.round(result.confidence * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Classification confidence">
            <div
              className="h-3 rounded-full bg-ink transition-[width] duration-200"
              style={{ width: pct(result.confidence) }}
            />
          </div>
        </div>
      </div>

      <section className="paper-card rotate-[0.4deg] p-4" aria-label="Scores for every archetype">
        <h3 className="font-display text-lg">All archetypes</h3>
        <ul className="mt-2 space-y-1">
          {ranked.map(({ id, score }) => (
            <li key={id} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
              <span className={id === result.archetype ? 'font-extrabold' : ''}>{ARCHETYPE_INFO[id].name}</span>
              <span className="h-2 rounded-full bg-black/5">
                <span
                  className={`block h-2 rounded-full ${id === result.archetype ? 'bg-vermilion' : 'bg-ink-soft/60'}`}
                  style={{ width: pct(score) }}
                />
              </span>
              <span className="text-right tabular-nums text-xs">{pct(score)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="paper-card p-4" aria-label="How each shape family scored">
        <h3 className="font-display text-lg">Rules + $P template</h3>
        <table className="mt-2 w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-ink-soft">
              <th className="font-bold">Family</th>
              <th className="text-right font-bold">Rule</th>
              <th className="text-right font-bold">$P</th>
              <th className="text-right font-bold">Fused</th>
            </tr>
          </thead>
          <tbody>
            {SHAPE_FAMILIES.map((f) => {
              const s = result.families[f];
              return (
                <tr key={f} className={s.fused >= 0.45 ? 'font-bold' : 'text-ink/70'}>
                  <td>{f}</td>
                  <td className="text-right">{s.rule.toFixed(2)}</td>
                  <td className="text-right">{s.template.toFixed(2)}</td>
                  <td className="text-right">{s.fused.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
