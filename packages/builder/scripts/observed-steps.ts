// People who decide for themselves think once on every world step they see, in order, however late it arrives.
// A wall clock would let the speed of the computer choose who gets to think. A paused world shows no step, so nobody thinks.
import type { LivedRun, PersonEdit } from "./lived-tape.ts";
import type { WorldObservation } from "./society-observation.ts";

interface Stepped {
  observe(next: WorldObservation): void;
  step(): void;
  idle(): Promise<void>;
  edit(agent: string, edit: PersonEdit["edit"]): unknown;
}
/** How the thinking keeps up: what the step cost, and how many seen steps still wait for theirs. */
export interface Pace { tick: number; ms: number; behind: number }

export function observedSteps(onPace: (pace: Pace) => void, onFault: (error: unknown) => void) {
  const waiting: WorldObservation[] = [], changes: (() => void)[] = [];
  let society: Stepped | undefined, tape: LivedRun | undefined, seen = -1, busy = false, closed = false;
  const change = (): void => { for (const next of changes.splice(0)) next(); };
  async function think(next: WorldObservation): Promise<void> {
    society?.observe(next);
    if (seen >= 0) society?.step();
    await society?.idle();
    seen = next.tick ?? 0;
  }
  async function live(next: WorldObservation): Promise<void> {
    const tick = next.tick ?? 0;
    // The page may show a frame again; a person lives it once.
    if (closed || tick <= seen) return;
    const from = performance.now();
    await think(next);
    const ms = performance.now() - from;
    // Kept before the world may go on: whoever reopens the run finds every step that led to the next one.
    await tape?.lived(next);
    change();
    onPace({ tick, ms, behind: waiting.length });
  }
  async function drain(work?: () => Promise<void>): Promise<void> {
    if (busy || !society) return;
    busy = true;
    try {
      if (work) await work();
      for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) await live(next);
    } catch (error) { if (!closed) onFault(error); } finally { busy = false; change(); }
  }
  return {
    open(next: Stepped, lived?: LivedRun): void {
      society = next;
      tape = lived;
      void drain(lived && (async () => {
        await lived.relive(async (past) => { if (closed) throw Error("The run stopped."); await think(past); }, ({ agent, edit }) => { next.edit(agent, edit); });
        const stopped = lived.shown();
        if (stopped) await live(stopped);
      }));
    },
    observe(shown: WorldObservation): void {
      const next = { ...shown };
      delete next.simRate; // the speed a viewer watches at is nothing a person sees
      waiting.push(next);
      void drain();
    },
    /** Gives a person something between two steps, never in the middle of a thought. */
    edit(agent: string, edit: PersonEdit["edit"]): Promise<unknown> {
      return new Promise((resolve, reject) => {
        changes.push(() => {
          try { const done = society?.edit(agent, edit); tape?.edited({ agent, edit }); resolve(done); }
          catch (error) { reject(error instanceof Error ? error : Error(String(error))); }
        });
        if (!busy) change();
      });
    },
    close(): void { closed = true; waiting.length = 0; },
  };
}
