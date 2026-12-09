// The contract every world engine keeps, checked in a real browser page:
// mount, live frames, pick, resize and dispose run without throwing, a mount in steps leaves the pane as it was
// until its last step, and dispose leaves no
// listener on a live node, no animation frame running and, for a WebGL view, no GPU geometry or texture. scripts/world-contract-driver.ts runs
// it in headless Chrome for each engine in the manifest.
import type { Society } from "@noopolis/model";
import type { LiveFrame, WorldActions, WorldDressing, WorldEngine, WorldMount, WorldUi, WorldView } from "./world-engine.ts";

export interface WorldContractFixture {
  project: Society;
  ui: WorldUi;
  dressing: WorldDressing;
  frames: readonly LiveFrame[];
  // The canvas the engine draws on, inside the world pane markup (workbench/world-pane WorldMarkup).
  canvas: HTMLCanvasElement;
  actions?: WorldActions;
}

export interface WorldContractReport {
  engine: string;
  steps: string[];
  picks: (string | null)[];
  listenersAfterDispose: string[];
  framesAfterDispose: number;
  // What a WebGL view still holds on the GPU after dispose (memory()); null for 2D views.
  gpuAfterDispose: { geometries: number; textures: number } | null;
}

interface Registration { target: EventTarget; type: string; listener: unknown; capture: boolean }

// Records every listener added while the engine is mounted, minus the ones it removes or aborts.
function trackListeners() {
  const proto = EventTarget.prototype, add = proto.addEventListener, remove = proto.removeEventListener;
  const live = new Set<Registration>();
  const capture = (options: boolean | EventListenerOptions | undefined) => typeof options === "boolean" ? options : !!options?.capture;
  proto.addEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions) {
    if (listener) {
      const entry: Registration = { target: this, type, listener, capture: capture(options) };
      const signal = typeof options === "object" ? options.signal : undefined;
      if (!signal?.aborted) {
        live.add(entry);
        signal?.addEventListener("abort", () => live.delete(entry), { once: true });
        if (typeof options === "object" && options.once) {
          const forget = () => live.delete(entry);
          add.call(this, type, forget, { once: true, capture: entry.capture });
        }
      }
    }
    add.call(this, type, listener, options);
  };
  proto.removeEventListener = function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions) {
    for (const entry of live)
      if (entry.target === this && entry.type === type && entry.listener === listener && entry.capture === capture(options)) live.delete(entry);
    remove.call(this, type, listener, options);
  };
  return {
    // Listeners still reachable after the pane is gone: on window, document or a connected node.
    leaks: () => [...live].filter(({ target }) => target === window || target === document ||
      (target instanceof Node && target.isConnected)).map(({ target, type }) =>
      (target === window ? "window" : target === document ? "document" : (target as Element).tagName?.toLowerCase() || "node") + ":" + type),
    restore() { proto.addEventListener = add; proto.removeEventListener = remove; },
  };
}

// Counts animation frames requested and not yet run or cancelled.
function trackFrames() {
  const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
  const pending = new Set<number>();
  window.requestAnimationFrame = (callback) => {
    const id = request.call(window, (time) => { pending.delete(id); callback(time); });
    pending.add(id);
    return id;
  };
  window.cancelAnimationFrame = (id) => { pending.delete(id); cancel.call(window, id); };
  return { pending: () => pending.size, restore() { window.requestAnimationFrame = request; window.cancelAnimationFrame = cancel; } };
}

const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// The pane's elements and text: what the page shows apart from the canvas pixels.
const paneShape = (pane: Element): string =>
  [...pane.querySelectorAll("*")].map((el) => el.tagName + "." + el.className).join(" ") + "|" + pane.textContent;

// Mounts through the engine's steps where it has them, checking that no step before the last touches the pane.
function mountView(engine: WorldEngine, target: WorldMount, pane: Element): WorldView {
  if (!engine.mountInSteps) return engine.mount(target);
  const steps = engine.mountInSteps(target), before = paneShape(pane);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    check(paneShape(pane) === before, engine.id + " changed the pane before its last mount step");
  }
}

export async function runWorldContractTests(engine: WorldEngine, fixture: WorldContractFixture): Promise<WorldContractReport> {
  const { project, ui, dressing, frames, canvas } = fixture;
  const report: WorldContractReport = {
    engine: engine.id, steps: [], picks: [], listenersAfterDispose: [], framesAfterDispose: 0, gpuAfterDispose: null,
  };
  const listeners = trackListeners(), animation = trackFrames();
  const pane = canvas.closest(".map-panel") ?? canvas.parentElement;
  check(pane, "The fixture canvas sits in a world pane");
  try {
    const view = mountView(engine, { canvas, project, ui, inspect: () => {}, actions: fixture.actions ?? {}, dressing }, pane);
    report.steps.push("init");
    for (const method of ["draw", "resize", "zoom", "fit", "pick", "setLiveFrame", "dispose"] as const)
      check(typeof view[method] === "function", engine.id + " view has no " + method + "()");
    check(frames.length > 0, "The fixture has simulation ticks");
    for (const frame of frames) {
      view.setLiveFrame(frame);
      view.draw();
    }
    report.steps.push("update");
    const { width, height } = canvas.getBoundingClientRect();
    for (const point of [{ x: width / 2, y: height / 2 }, { x: 4, y: 4 }, { x: width * 0.3, y: height * 0.6 }]) {
      const hit = view.pick(point);
      check(hit === null || typeof hit === "string", engine.id + " pick() returns an id or null");
      report.picks.push(hit);
    }
    report.steps.push("pick");
    const host = canvas.parentElement;
    if (host instanceof HTMLElement) host.style.width = Math.round(width * 0.7) + "px";
    view.resize();
    view.zoom(1);
    view.fit();
    view.draw();
    if (host instanceof HTMLElement) host.style.width = "";
    view.resize();
    report.steps.push("resize");
    view.setLiveFrame(null);
    const gpu = view.memory?.() ?? null;
    if (gpu) check(gpu.geometries > 0, engine.id + " reports GPU memory but holds no geometry while mounted");
    view.dispose();
    report.gpuAfterDispose = view.memory?.() ?? null;
    pane.replaceChildren();
    report.steps.push("dispose");
    // Flights and fades may finish their current frame; nothing may keep scheduling after that.
    for (let i = 0; i < 30 && animation.pending(); i++) await nextFrame();
    report.framesAfterDispose = animation.pending();
    report.listenersAfterDispose = listeners.leaks();
  } finally {
    listeners.restore();
    animation.restore();
  }
  check(!report.framesAfterDispose, engine.id + " keeps " + report.framesAfterDispose + " animation frames after dispose");
  const gpu = report.gpuAfterDispose;
  check(!gpu || (!gpu.geometries && !gpu.textures), engine.id + " keeps GPU resources after dispose: " + JSON.stringify(gpu));
  check(!report.listenersAfterDispose.length, engine.id + " leaks listeners: " + report.listenersAfterDispose.join(", "));
  return report;
}
