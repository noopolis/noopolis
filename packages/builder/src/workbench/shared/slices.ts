// Runs work split into steps (a generator that yields between them) on the main thread without one long task:
// each slice runs in a task of its own, the first too (so it never adds to the task that asked for it), its steps
// back to back until it has taken `budget` ms, then the page gets the thread (input, paint, other tasks) before the
// next slice. A step itself always runs whole.

interface Scheduler { yield?(): Promise<void> }

// The next task: scheduler.yield() where the browser has it (it resumes ahead of other queued tasks), else a
// message, which unlike a timer is not clamped.
export function yieldToPage(): Promise<void> {
  const { scheduler } = globalThis as typeof globalThis & { scheduler?: Scheduler };
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); done(); };
    channel.port2.postMessage(null);
  });
}

/** The steps' result, or undefined when `open()` turned false between slices; abandoned steps are returned, so
 *  their `finally` blocks release what they held. */
export async function runInSlices<T>(steps: Generator<void, T, void>, open: () => boolean, budget = 12): Promise<T | undefined> {
  for (;;) {
    await yieldToPage();
    if (!open()) {
      steps.return(undefined as T);
      return undefined;
    }
    const started = performance.now();
    do {
      const next = steps.next();
      if (next.done) return next.value;
    } while (performance.now() - started < budget);
  }
}
