import { lazy, Suspense, useEffect, useState } from 'react';
import { ClassifierLab } from './lab/ClassifierLab';

// Phaser is big; only load it when the sandbox is opened.
const SandboxPage = lazy(() => import('./sandbox/SandboxPage'));

type Route = 'lab' | 'sandbox';

function routeFromHash(): Route {
  return window.location.hash === '#/sandbox' ? 'sandbox' : 'lab';
}

/** App shell: hash routing between the shape lab and the sandbox. Menus arrive in step 6. */
export function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <>
      <nav aria-label="Main" className="mx-auto flex max-w-7xl gap-1 px-4 pt-4 sm:pl-20">
        {(
          [
            ['lab', '#/lab', 'Shape lab'],
            ['sandbox', '#/sandbox', 'Sandbox'],
          ] as const
        ).map(([id, href, label]) => (
          <a
            key={id}
            href={href}
            aria-current={route === id ? 'page' : undefined}
            className={`rounded-t px-3 py-1 font-display text-lg ${route === id ? 'bg-ink text-paper' : 'text-ink hover:bg-ink/10'}`}
          >
            {label}
          </a>
        ))}
      </nav>
      {route === 'lab' ? (
        <ClassifierLab />
      ) : (
        <Suspense fallback={<p className="mx-auto max-w-7xl px-4 pt-6 font-display text-2xl sm:pl-20">Sharpening pencils…</p>}>
          <SandboxPage />
        </Suspense>
      )}
    </>
  );
}
