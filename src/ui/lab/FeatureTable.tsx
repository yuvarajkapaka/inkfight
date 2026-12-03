import type { Classification } from '../../drawing/classifier';
import type { StrokeFeatures } from '../../drawing/features';

type Row = [label: string, value: string, hint: string];

const n = (v: number, d = 2) => v.toFixed(d);
const deg = (v: number) => `${Math.round((v * 180) / Math.PI)}°`;

function rows(f: StrokeFeatures): Row[] {
  return [
    ['Length', `${Math.round(f.length)} px`, 'Total path length (canvas is 512 px)'],
    ['Bounding box', `${Math.round(f.bbox.width)} × ${Math.round(f.bbox.height)}`, 'Width × height'],
    ['Aspect ratio', n(f.aspectRatio, 1), 'Bounding-box long side / short side'],
    ['Elongation', n(f.elongation, 1), 'PCA: how stretched, at any rotation'],
    ['Closed', f.isClosed ? `yes (${n(f.closedness)})` : `no (${n(f.closedness)})`, 'Do the ends meet (or cross)?'],
    ['Closure gap', `${Math.round(f.closureGap)} px`, 'Distance between the ends'],
    ['Corners', `${f.cornerCount}${f.corners.length ? ` (${f.corners.map((c) => deg(c.angle)).join(', ')})` : ''}`, 'Sharp, concentrated turns'],
    ['Alternating corners', String(f.alternatingCorners), 'Corners that switch direction (zigzags)'],
    ['Total turning', deg(f.totalTurning), 'Σ|bend|: circle ≈ 360°'],
    ['Windings', n(f.windings), 'How many times it winds around'],
    ['Curvature variance', n(f.curvatureVariance, 3), 'Jagged vs. smooth bending'],
    ['Curvature flips', String(f.curvatureSignChanges), 'Left↔right bend changes (waves)'],
    ['Straightness', n(f.straightness), 'End-to-end distance / length'],
    ['Symmetry', n(f.symmetry), 'Mirror match about the best axis'],
    ['Self-intersections', String(f.selfIntersections), 'Times the stroke crosses itself'],
    ['End loop', f.endLoop ? `${f.endLoop.at}, ${Math.round(f.endLoop.loopFraction * 100)}% loop` : '—', 'Stick-with-a-ball pattern'],
    ['Circularity', n(f.circularity), '4πA/P²: perfect circle = 1'],
    ['Fill ratio', n(f.fillRatio), 'Area / tightest rectangle'],
    ['Radial deviation', n(f.radialDeviation), 'Spread of distance from centre'],
    ['Radial trend', n(f.radialTrend), 'Spirals: radius grows steadily (±1)'],
  ];
}

export function FeatureTable({ result }: { result: Classification | null }) {
  const d = result?.features;
  const primary = d?.strokes[d.primaryIndex];
  return (
    <section className="paper-card p-4" aria-label="Extracted features">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-lg">Features</h3>
        {d && d.strokeCount > 1 && (
          <span className="text-xs text-ink-soft">
            {d.strokeCount} strokes · showing the longest
          </span>
        )}
      </div>
      {primary ? (
        <dl className="mt-2 grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">
          {rows(primary).map(([label, value, hint]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-dashed border-ink/10 py-1" title={hint}>
              <dt className="text-ink/75">{label}</dt>
              <dd className="font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">Features appear here as you draw.</p>
      )}
    </section>
  );
}
