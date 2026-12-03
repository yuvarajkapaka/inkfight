/** "Reach 8 · Weight 6 · Speed 3": the stats card shown after drawing. */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { HitReport } from '../../game/bridge';
import { ARCHETYPE_INFO } from '../../config/archetypes';
import type { WeaponPlan } from '../../physics/weaponPlan';
import type { WeaponStats } from '../../physics/weaponStats';

interface WeaponCardProps {
  readonly plan: WeaponPlan | null;
  readonly stats: WeaponStats | null;
  readonly lastHit: HitReport | null;
  readonly bestHit: number;
}

const RATINGS = [
  ['reach', 'Reach'],
  ['weight', 'Weight'],
  ['speed', 'Speed'],
] as const;

export function WeaponCard({ plan, stats, lastHit, bestHit }: WeaponCardProps) {
  const reduce = useReducedMotion();
  if (!plan || !stats) {
    return (
      <section className="sticky-note p-4" aria-live="polite">
        <p className="font-display text-xl">Draw a weapon</p>
        <p className="mt-1 text-sm text-ink-soft">It appears in the fighter's hand as soon as you lift the pen.</p>
      </section>
    );
  }
  const info = ARCHETYPE_INFO[plan.archetype];
  return (
    <section className="paper-card p-4" aria-live="polite" aria-label="Weapon stats">
      <AnimatePresence mode="wait">
        <motion.p
          key={`${plan.archetype}-${stats.mass.toFixed(3)}`}
          className="font-display text-3xl -rotate-2 text-vermilion"
          initial={reduce ? { opacity: 0 } : { scale: 1.6, opacity: 0, rotate: -8 }}
          animate={{ scale: 1, opacity: 1, rotate: -2 }}
          transition={reduce ? { duration: 0.15 } : { type: 'spring', stiffness: 500, damping: 18 }}
        >
          {info.stamp}
        </motion.p>
      </AnimatePresence>
      <p className="mt-1 font-display text-xl tabular-nums">
        {RATINGS.map(([key, label]) => `${label} ${stats.ratings[key]}`).join(' · ')}
      </p>
      <div className="mt-3 space-y-1.5">
        {RATINGS.map(([key, label]) => (
          <div key={key} className="flex items-center gap-2 text-xs">
            <span className="w-12 text-ink-soft">{label}</span>
            <div className="h-2 flex-1 rounded-full bg-ink/10" role="meter" aria-label={label} aria-valuemin={1} aria-valuemax={10} aria-valuenow={stats.ratings[key]}>
              <div className="h-2 rounded-full bg-ink" style={{ width: `${stats.ratings[key] * 10}%` }} />
            </div>
          </div>
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
        <dt className="text-ink-soft">Drawing quality</dt>
        <dd className="text-right font-bold tabular-nums">×{stats.quality.toFixed(2)}</dd>
        <dt className="text-ink-soft">Damage</dt>
        <dd className="text-right font-bold tabular-nums">×{stats.damage.toFixed(2)}</dd>
        <dt className="text-ink-soft">Durability</dt>
        <dd className="text-right font-bold tabular-nums">{stats.durability}</dd>
        <dt className="text-ink-soft">Mass</dt>
        <dd className="text-right font-bold tabular-nums">{stats.mass.toFixed(2)}</dd>
        <dt className="text-ink-soft">Ink</dt>
        <dd className="text-right font-bold tabular-nums">{Math.round(plan.ink.total)} px</dd>
        <dt className="text-ink-soft">Physics bodies</dt>
        <dd className="text-right font-bold tabular-nums">{plan.bodies.length}</dd>
      </dl>
      <p className="mt-3 border-t border-dashed border-ink/20 pt-2 text-sm tabular-nums">
        {lastHit ? (
          <>
            Last hit <strong className="text-vermilion">{Math.round(lastHit.damage)}</strong>
            <span className="text-ink-soft"> at {Math.round(lastHit.speed)} px/s, effective mass {lastHit.effectiveMass.toFixed(2)}</span>
            <br />
            Best hit <strong>{Math.round(bestHit)}</strong>
          </>
        ) : (
          <span className="text-ink-soft">Swing at the dummy or the bag.</span>
        )}
      </p>
    </section>
  );
}
