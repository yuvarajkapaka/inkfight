/**
 * Record real drawings as labelled test fixtures. Saved samples persist in
 * localStorage; "Download" produces `<archetype>.recorded.json` in the same
 * format as tests/fixtures/drawings/*.json, so dropping the file into that
 * folder adds it to the test-suite automatically.
 */
import { useState } from 'react';
import { ARCHETYPES, type ArchetypeId } from '../../drawing/archetypes';
import type { Drawing } from '../../drawing/types';
import { ARCHETYPE_INFO } from '../../config/archetypes';

const STORAGE_KEY = 'inkfight.recordedFixtures.v1';

type StoredSample = { id: string; source: 'recorded'; strokes: number[][][] };
type Store = Partial<Record<ArchetypeId, StoredSample[]>>;

function readStore(): Store {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function FixtureRecorder({ drawing, suggested }: { drawing: Drawing; suggested: ArchetypeId | null }) {
  const [store, setStore] = useState<Store>(readStore);
  const [label, setLabel] = useState<ArchetypeId | ''>('');
  const [confirmForget, setConfirmForget] = useState(false);
  const effective = label || suggested || 'spear';
  const total = Object.values(store).reduce((s, list) => s + (list?.length ?? 0), 0);

  const persist = (next: Store) => {
    setStore(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const save = () => {
    if (drawing.length === 0) return;
    const list = store[effective] ?? [];
    const t0 = drawing[0]![0]!.t;
    const sample: StoredSample = {
      id: `${effective}-recorded-${Date.now().toString(36)}`,
      source: 'recorded',
      strokes: drawing.map((s) => s.map((p) => [r1(p.x), r1(p.y), Math.round(p.t - t0), Math.round(p.pressure * 100) / 100])),
    };
    persist({ ...store, [effective]: [...list, sample] });
  };

  const download = (archetype: ArchetypeId) => {
    const samples = store[archetype] ?? [];
    const blob = new Blob([JSON.stringify({ archetype, samples }) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${archetype}.recorded.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="paper-card p-4" aria-label="Record test fixtures">
      <h3 className="font-display text-lg">Record test drawings</h3>
      <p className="mt-1 text-xs text-ink-soft">
        Label what you <em>meant</em> to draw and save it. Downloaded files go in{' '}
        <code className="rounded bg-black/5 px-1">tests/fixtures/drawings/</code>, where the tests pick them up.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-sm" htmlFor="fixture-label">
          This is a
        </label>
        <select
          id="fixture-label"
          className="rounded border border-ink/20 bg-white px-2 py-1 text-sm"
          value={effective}
          onChange={(e) => setLabel(e.target.value as ArchetypeId)}
        >
          {ARCHETYPES.map((a) => (
            <option key={a} value={a}>
              {ARCHETYPE_INFO[a].name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={save}
          disabled={drawing.length === 0}
          className="rounded border-2 border-ink px-3 py-1 text-sm font-bold hover:bg-ink hover:text-paper disabled:opacity-40"
        >
          Save sample
        </button>
      </div>
      {total > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 text-xs">
          {ARCHETYPES.filter((a) => (store[a]?.length ?? 0) > 0).map((a) => (
            <li key={a}>
              <button
                type="button"
                onClick={() => download(a)}
                className="rounded-full bg-ink/10 px-2 py-1 hover:bg-ink/20"
                title={`Download ${a}.recorded.json`}
              >
                ⬇ {ARCHETYPE_INFO[a].name} × {store[a]!.length}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                if (confirmForget) persist({});
                setConfirmForget(!confirmForget);
              }}
              onBlur={() => setConfirmForget(false)}
              className="rounded-full px-2 py-1 text-vermilion hover:underline"
            >
              {confirmForget ? `really delete ${total}?` : 'forget all'}
            </button>
          </li>
        </ul>
      )}
    </section>
  );
}
