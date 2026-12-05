// Work split into steps: a generator that yields between them. A step may yield a promise for work the browser
// finishes off the main thread (shader programs linking); sliced runs wait for it before the next step, a run at
// once goes on and lets the next step block on it if it must.
export type Steps<T> = Generator<Promise<unknown> | void, T, void>;
// Steps that only pause: no step waits for anything.
export type WorkSteps<T> = Generator<void, T, void>;

// Runs the steps all at once, where nothing may wait.
export function finishSteps<T>(steps: Steps<T>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

// A mount with no steps of its own, as steps.
// eslint-disable-next-line require-yield
export function* inOneStep<T>(run: () => T): WorkSteps<T> {
  return run();
}
