// Idle-slice scheduler that prepares street building floors and weather surfaces before the first live frame.
import { automaticPhone } from "../../../shared/three/index.ts";
import { frameWork, qualityChoice, type WorkSteps } from "../../../core/index.ts";

export interface IdlePreparer {
  whenPrepared(waitForRealMap: boolean): Promise<void> | null;
  dispose(): void;
}

export function createIdlePreparer(steps: Generator<Promise<unknown> | void, void>, opening = true): IdlePreparer {
  const waitIdle = { timeout: 100 }, idling = "requestIdleCallback" in globalThis;
  let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false, prepared = false;
  let work: "prepare" | "firstFrame" | "phoneOpening" = "prepare";
  const onPrepared: (() => void)[] = [];
  const schedule = (): void => {
    if (stopped) return;
    if (work !== "prepare") timer = setTimeout(() => { timer = undefined; prepare(); });
    else idle = requestIdleCallback(prepare, waitIdle);
  };
  const prepare = (deadline?: IdleDeadline): void => frameWork(work, ms => {
    idle = undefined;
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
      if (work === "prepare") {
        work = opening && automaticPhone() && qualityChoice() === "auto" && globalThis.navigator?.maxTouchPoints > 0
          ? "phoneOpening" : "firstFrame";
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
      const run = running = createIdlePreparer(steps(), false);
      ready = run.whenPrepared(true);
      if (ready) void ready.then(() => { running = undefined; ready = null; });
      else running = undefined;
      return ready;
    },
    dispose() { disposed = true; running?.dispose(); },
  };
}

type PrepareOnce = (key: object, prepare: () => WorkSteps<void>) => void;
const visibleWork = new WeakMap<object, PrepareOnce>();
export const visibleStreetWork = (canvas: object) => visibleWork.get(canvas);

// Empty squares can wait for idle time. Visible people need progress even when
// the city paints continuously. Both pause until the last finger leaves the map.
export function idleStreetWork(canvas: HTMLCanvasElement, signal: AbortSignal): PrepareOnce | undefined {
  const space = canvas.parentElement;
  if (!space || !(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone() || qualityChoice() !== "auto") return;
  const fingers = new Set<number>(), started = new WeakSet<object>();
  let idle: IdlePreparer | undefined, background: WorkSteps<void> | undefined;
  let frame: number | undefined, visible: WorkSteps<void> | undefined;
  const resume = () => {
    if (fingers.size || signal.aborted) return;
    if (visible && frame === undefined) frame = requestAnimationFrame(advance);
    if (background && !idle) idle = createIdlePreparer(background);
  };
  function advance() {
    frame = undefined;
    frameWork("firstFrame", ms => {
      const until = performance.now() + Math.min(ms, 4);
      while (visible && performance.now() < until) if (visible.next().done) visible = undefined;
    });
    resume();
  }
  const pause = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    idle?.dispose(); idle = undefined;
  };
  const opts = { signal, passive: true, capture: true };
  const lift = (event: PointerEvent) => { fingers.delete(event.pointerId); resume(); };
  space.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") { fingers.add(event.pointerId); pause(); }
  }, opts);
  space.addEventListener("pointerup", lift, opts);
  space.addEventListener("pointercancel", lift, opts);
  signal.addEventListener("abort", () => { pause(); visibleWork.delete(canvas); }, { once: true });
  visibleWork.set(canvas, (key, prepare) => {
    if (started.has(key) || signal.aborted) return;
    started.add(key);
    visible = prepare();
    resume();
  });
  if (!("requestIdleCallback" in globalThis)) return;
  return (key, prepare) => {
    if (started.has(key) || signal.aborted) return;
    started.add(key);
    background = (function* () { yield* prepare(); background = undefined; idle = undefined; })();
    resume();
  };
}
