/**
 * Fixed-timestep accumulator. Rendering runs at whatever rate the display
 * gives us; physics always advances in identical steps, so a fight plays out
 * the same on a 60 Hz laptop and a 144 Hz monitor (and, later, on both ends of
 * an online match).
 */
export class FixedStepper {
  private accumulator = 0;

  constructor(
    readonly stepMs: number,
    /** Cap on steps per frame so a slow frame can't snowball ("spiral of death"). */
    readonly maxSteps = 5,
  ) {}

  /** Advance by a frame's elapsed time, calling `step` zero or more times. Returns the number of steps. */
  advance(frameMs: number, step: (stepMs: number) => void): number {
    this.accumulator += Math.max(0, frameMs);
    let steps = 0;
    while (this.accumulator >= this.stepMs && steps < this.maxSteps) {
      step(this.stepMs);
      this.accumulator -= this.stepMs;
      steps++;
    }
    // Drop time we can't catch up on (tab was hidden, debugger paused…).
    if (steps === this.maxSteps && this.accumulator >= this.stepMs) this.accumulator = 0;
    return steps;
  }

  /** How far we are into the next step (0…1), for render interpolation. */
  get alpha(): number {
    return this.accumulator / this.stepMs;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
