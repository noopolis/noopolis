// Idle-slice scheduler that prepares street building floors and weather surfaces before the first live frame.
export interface IdlePreparer {
  whenPrepared(waitForRealMap: boolean): Promise<void> | null;
  dispose(): void;
}

export function createIdlePreparer(steps: Generator<Promise<unknown> | void, void>): IdlePreparer {
  const waitIdle = { timeout: 100 }, SLICE = 10, idling = "requestIdleCallback" in globalThis;
  let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false, prepared = false, hurry = false;
  const onPrepared: (() => void)[] = [];
  const schedule = (): void => {
    if (stopped) return;
    if (hurry) timer = setTimeout(() => { timer = undefined; prepare(); });
    else idle = requestIdleCallback(prepare, waitIdle);
  };
  const prepare = (deadline?: IdleDeadline): void => {
    idle = undefined;
    const started = performance.now();
    let last = 0, now = started;
    do {
      const next = steps.next(), before = now;
      if (stopped) return;
      if (next.done) {
        prepared = true;
        for (const done of onPrepared.splice(0)) done();
        return;
      }
      if (next.value) {
        void next.value.then(schedule);
        return;
      }
      now = performance.now();
      last = now - before;
    } while (now - started + last < Math.min(SLICE, deadline ? deadline.timeRemaining() : SLICE));
    schedule();
  };
  if (idling) schedule();
  return {
    whenPrepared(waitForRealMap) {
      if (prepared || !idling || !waitForRealMap) return null;
      if (!hurry) {
        hurry = true;
        if (idle !== undefined) { cancelIdleCallback(idle); schedule(); }
      }
      return new Promise<void>((done) => onPrepared.push(done));
    },
    dispose() {
      stopped = true;
      if (idle !== undefined) cancelIdleCallback(idle);
      clearTimeout(timer);
    },
  };
}
