/**
 * Mounts the Phaser sandbox in a focusable box. Keys go to the game only
 * while it has focus (click it), so the rest of the page stays usable.
 */
import { useEffect, useRef } from 'react';
import type * as Phaser from 'phaser';
import type { SandboxBridge } from '../../game/bridge';
import { createSandboxGame } from '../../game/createSandboxGame';

export function GameView({ bridge }: { bridge: SandboxBridge }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;
    // Phaser draws text on canvas, so the marker font has to be loaded first.
    const fonts = document.fonts?.load('24px "Permanent Marker"') ?? Promise.resolve();
    void fonts
      .catch(() => undefined)
      .then(() => {
        if (!cancelled && host.current) game = createSandboxGame(host.current, bridge);
      });
    return () => {
      cancelled = true;
      game?.destroy(true);
      bridge.detach();
    };
  }, [bridge]);

  return (
    <div
      ref={host}
      tabIndex={0}
      role="application"
      aria-label="Sandbox arena. Click to focus, then use A and D to move, W to jump, and the mouse to aim your weapon."
      onPointerDown={(e) => e.currentTarget.focus()}
      className="aspect-video w-full overflow-hidden rounded-sm outline-none ring-ink/40 focus-visible:ring-4"
    />
  );
}
