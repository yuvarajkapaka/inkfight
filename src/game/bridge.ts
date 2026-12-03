/**
 * A small typed channel between the React UI and a Phaser scene. React sends
 * commands (equip this weapon, reset); the scene reports events (a hit
 * landed). Commands sent before the scene is ready are queued.
 */
import type { WeaponPlan } from '../physics/weaponPlan';
import type { Impact } from '../physics/impact';

export interface HitReport extends Impact {
  /** Which target was hit. */
  readonly target: string;
}

export interface SandboxCommands {
  equip(plan: WeaponPlan | null): void;
  reset(): void;
}

type Listener<T> = (value: T) => void;

export class SandboxBridge implements SandboxCommands {
  private scene: SandboxCommands | null = null;
  private pending: Array<(scene: SandboxCommands) => void> = [];
  private hitListeners = new Set<Listener<HitReport>>();

  /** Called by the scene once it can take commands. */
  attach(scene: SandboxCommands): void {
    this.scene = scene;
    for (const run of this.pending.splice(0)) run(scene);
  }

  detach(): void {
    this.scene = null;
  }

  equip(plan: WeaponPlan | null): void {
    this.send((s) => s.equip(plan));
  }

  reset(): void {
    this.send((s) => s.reset());
  }

  onHit(listener: Listener<HitReport>): () => void {
    this.hitListeners.add(listener);
    return () => this.hitListeners.delete(listener);
  }

  /** Called by the scene. */
  reportHit(hit: HitReport): void {
    for (const l of this.hitListeners) l(hit);
  }

  private send(run: (scene: SandboxCommands) => void): void {
    if (this.scene) run(this.scene);
    else {
      // Only the latest equip/reset matters before the scene starts.
      this.pending = [run];
    }
  }
}
