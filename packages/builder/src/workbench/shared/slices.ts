// Runs work split into steps (a generator that yields between them) on the main thread without one long task:
// each slice runs in a task of its own, the first too (so it never adds to the task that asked for it), its steps
// back to back while the next (expected to take as long as the last) still fits in `budget` ms, then the page gets
// the thread (input, paint, other tasks) before the next slice. A step itself always runs whole. A step that yields a promise ends its slice: the next starts once it
// settles (work the browser does off the main thread, such as linking shader programs).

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
export async function runInSlices<T>(steps: Generator<PromiseLike<unknown> | void, T, void>, open: () => boolean, budget = 12):
  Promise<T | undefined> {
  let waiting: PromiseLike<unknown> | void = undefined;
  for (;;) {
    // A failed wait is the next step's to find (it runs without what it waited for).
    if (waiting) await waiting.then(undefined, () => undefined);
    await yieldToPage();
    if (!open()) {
      steps.return(undefined as T);
      return undefined;
    }
    const started = performance.now();
    let last = 0, now = started;
    do {
      const next = steps.next(), before = now;
      if (next.done) return next.value;
      waiting = next.value;
      now = performance.now();
      last = now - before;
    } while (!waiting && now - started + last < budget);
  }
}
