// How many world steps the live clock takes for one picture. A step slower than a picture takes one, as it always did.
// At a fast speed a picture shows several steps later than the one before it. Every step is taken whole and in order, so
// the run comes out the same at every speed; when the computer cannot keep up, the clock runs slower instead.
export const PICTURE_MS = 1000 / 60;
/** The time the steps of one picture may use before the next picture is drawn. */
export const STEP_BUDGET_MS = 6;

/** Whether steps of this length follow each other faster than pictures do. */
export const faster = (stepMs: number): boolean => stepMs < PICTURE_MS * .95;

export class StepBurst {
  private drawnAt: number | undefined;
  private owed = 1;

  /** A picture is drawn: its steps begin. Time the steps could not fill is lost, never caught up. */
  picture(now: number, stepMs: number): void {
    const steps = this.drawnAt === undefined ? 1 : (now - this.drawnAt) / stepMs;
    this.owed = Math.max(1, Math.min(this.owed, 1) + steps);
    this.drawnAt = now;
  }
  /** One step is taken. */
  step(): void { this.owed = Math.max(0, this.owed - 1); }
  /** Whether the next step still belongs to this picture. */
  again(now: number, stepMs: number): boolean {
    return faster(stepMs) && this.drawnAt !== undefined && this.owed >= 1 && now - this.drawnAt < STEP_BUDGET_MS;
  }
  reset(): void { this.drawnAt = undefined; this.owed = 1; }
}
