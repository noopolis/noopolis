// A cutaway's built floors let go once its building has stayed closed a while (city-cutaway.ts cutawayBuilder's forget).
export interface Timer { start(run: () => void, ms: number): unknown; stop(handle: unknown): void }
const clock: Timer = { start: (run, ms) => setTimeout(run, ms), stop: (handle) => clearTimeout(handle as number) };

// How long a closed building keeps its built floors, in milliseconds: a landmark's hold a hundred megabytes, which
// every full garbage collection walks, while a quick reopen should cost nothing.
export const KEEP_CLOSED_MS = 10_000;

/** Lets a building's floors go once it has stayed closed for `wait`. Call it with the open building's id whenever the
 *  cut is drawn, or null when none is open (a closed view may not draw again, so a timer does the waiting). */
export function forgetClosed(forget: (id: string) => void, wait = KEEP_CLOSED_MS, timer: Timer = clock): (open: string | null) => void {
  let held: string | null = null, pending: unknown;
  return (open) => {
    if (open) {
      if (pending !== undefined) timer.stop(pending);
      pending = undefined;
      held = open;
    } else if (held && pending === undefined) {
      const id = held;
      pending = timer.start(() => { pending = undefined; held = null; forget(id); }, wait);
    }
  };
}
