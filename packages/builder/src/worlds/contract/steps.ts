// Work split into steps (a generator that yields between them) runs all at once where nothing may wait.
export function finishSteps<T>(steps: Generator<void, T, void>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

// A mount with no steps of its own, as steps.
// eslint-disable-next-line require-yield
export function* inOneStep<T>(run: () => T): Generator<void, T, void> {
  return run();
}
