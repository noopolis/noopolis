// Idle-slice scheduler that prepares street building floors and weather surfaces before the first live frame.
import { frameWork } from "../../../core/index.ts";
import { isSoftwareWebGl } from "../../../shared/three/index.ts";

export interface IdlePreparer {
  whenPrepared(waitForRealMap: boolean): Promise<void> | null;
  dispose(): void;
}

export function createIdlePreparer(steps: Generator<Promise<unknown> | void, void>): IdlePreparer {
  const waitIdle = { timeout: 100 }, idling = "requestIdleCallback" in globalThis;
  let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false, prepared = false, hurry = false;
  const onPrepared: (() => void)[] = [];
  const schedule = (): void => {
    if (stopped) return;
    if (hurry) timer = setTimeout(() => { timer = undefined; prepare(); });
    else idle = requestIdleCallback(prepare, waitIdle);
  };
  const prepare = (deadline?: IdleDeadline): void => frameWork(hurry ? "firstFrame" : "prepare", raw => {
    idle = undefined;
    const ms = hurry && isSoftwareWebGl() ? Math.max(raw, 250) : raw;
    if (!ms) { schedule(); return; }
    const started = performance.now();
    let last = 0, now = started;
    do {
      const next = steps.next(), before = now;
      if (stopped) return;
      if (next.done) {
        prepared = true;
        // Applying and painting the first live frame gets its own task after the last preparation slice.
        if (onPrepared.length) timer = setTimeout(() => { for (const done of onPrepared.splice(0)) done(); }, 0);
        return;
      }
      if (next.value) {
        void next.value.then(schedule);
        return;
      }
      now = performance.now();
      last = now - before;
    } while (now - started + last < Math.min(ms, deadline ? deadline.timeRemaining() : ms));
    schedule();
  });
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

// Only where idle slices run can a live frame leave work for later; elsewhere (plain Node) it is done at once.
export const deferred = "requestIdleCallback" in globalThis;

// Runs work a live frame asked for and would not wait on, in slices, and again whenever more is asked for.
export function catchUpPreparer(steps: () => Generator<Promise<unknown> | void, void>): { ask(): Promise<void> | null; dispose(): void } {
  let running: IdlePreparer | undefined, ready: Promise<void> | null = null, disposed = false;
  return {
    ask() {
      if (running || disposed) return ready;
      const run = running = createIdlePreparer(steps());
      ready = run.whenPrepared(true);
      if (ready) void ready.then(() => { running = undefined; ready = null; });
      else running = undefined;
      return ready;
    },
    dispose() { disposed = true; running?.dispose(); },
  };
}
