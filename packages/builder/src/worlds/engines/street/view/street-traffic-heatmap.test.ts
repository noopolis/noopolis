// Guards that the traffic heatmap overlay never lingers after a coarse jump, pause, zoom, or reset
// when the visitor has not switched any heatmap layer on, while staying visible when switched on.
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { createStreetTrafficHeatmap, type HeatmapSceneInput, type TrafficHeatmapUi } from "./street-traffic-heatmap.ts";

interface FakeEl {
  tagName: string;
  className: string;
  hidden: boolean;
  textContent: string;
  type: string;
  width: number;
  height: number;
  dataset: Record<string, string>;
  style: Record<string, string>;
  children: FakeEl[];
  parentElement: FakeEl | null;
  classList: { add(c: string): void; remove(c: string): void; toggle(c: string, on?: boolean): void };
  setAttribute(k: string, v: string): void;
  addEventListener(): void;
  remove(): void;
  append(...kids: FakeEl[]): void;
  insertBefore(kid: FakeEl): void;
  replaceChildren(...kids: (FakeEl | string)[]): void;
  querySelector(sel: string): FakeEl | null;
  closest(): null;
  getContext(): FakeCtx;
}

interface FakeCtx {
  clearCalls: number;
  strokeCalls: number;
  save(): void;
  restore(): void;
  setTransform(): void;
  clearRect(): void;
  beginPath(): void;
  moveTo(): void;
  lineTo(): void;
  arc(): void;
  stroke(): void;
  fill(): void;
  setLineDash(): void;
  lineCap: string;
  lineJoin: string;
  lineWidth: number;
  lineDashOffset: number;
  globalAlpha: number;
  strokeStyle: string;
  fillStyle: string;
}

function makeCtx(): FakeCtx {
  const ctx: FakeCtx = {
    clearCalls: 0,
    strokeCalls: 0,
    save() {},
    restore() {},
    setTransform() {},
    clearRect() { ctx.clearCalls++; },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    stroke() { ctx.strokeCalls++; },
    fill() {},
    setLineDash() {},
    lineCap: "",
    lineJoin: "",
    lineWidth: 1,
    lineDashOffset: 0,
    globalAlpha: 1,
    strokeStyle: "",
    fillStyle: "",
  };
  return ctx;
}

function makeEl(tag: string, ctx: FakeCtx): FakeEl {
  const classes = new Set<string>();
  const el: FakeEl = {
    tagName: tag.toUpperCase(),
    className: "",
    hidden: false,
    textContent: "",
    type: "",
    width: 0,
    height: 0,
    dataset: {},
    style: {},
    children: [],
    parentElement: null,
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on ?? !classes.has(c)) classes.add(c); else classes.delete(c); },
    },
    setAttribute() {},
    addEventListener() {},
    remove() {
      if (!el.parentElement) return;
      el.parentElement.children = el.parentElement.children.filter((k) => k !== el);
      el.parentElement = null;
    },
    append(...kids) {
      for (const k of kids) { k.parentElement = el; el.children.push(k); }
    },
    insertBefore(kid) { kid.parentElement = el; el.children.push(kid); },
    replaceChildren(...kids) {
      el.children = [];
      for (const k of kids) if (typeof k !== "string") { k.parentElement = el; el.children.push(k); }
    },
    querySelector(sel) {
      const cls = sel.startsWith(".") ? sel.slice(1) : "";
      for (const k of el.children) {
        if (cls && k.className.split(" ").includes(cls)) return k;
        const nested = k.querySelector(sel);
        if (nested) return nested;
      }
      return null;
    },
    closest() { return null; },
    getContext() { return ctx; },
  };
  return el;
}

function makeCamera(scale = 2.4): SceneCamera {
  return {
    w: 1280,
    h: 960,
    scale,
    ox: 640,
    oy: 480,
    right: [1, 0, 0],
    down: [0, 1, 0],
    project: ([x, , z]: readonly [number, number, number]) => ({ x: 640 + x * scale, y: 480 + z * scale, depth: 10 }),
  } as unknown as SceneCamera;
}

function makeScene(): HeatmapSceneInput {
  return {
    streetPaths: {
      roads: [{
        id: "spuistraat",
        label: "Spuistraat",
        halfWidth: 3,
        lanes: 2,
        points: [[-20, 0.33, 0], [20, 0.33, 0]],
      }],
      walkways: [],
      road: { edges: [] },
      walk: { edges: [] },
      track: { edges: [] },
    },
    buildings: new Map(),
    places: new Map(),
    districts: [],
  } as unknown as HeatmapSceneInput;
}

const sampleWalkers = [{ at: [0, 0.33, 0] as const, moving: true }];
const sampleVehicles = [{ at: [2, 0.33, 0] as const, mode: "tram", moving: true }];

const coarseFrame = (tick: number): NormalizedLiveFrame => ({
  tick,
  renderTick: tick,
  loop: 0,
  agents: [],
  fidelity: "coarse",
  seeking: { fromTick: 0, toTick: 1680, currentTick: tick, progress: 0.5, fromMinute: 780, toMinute: 1050 },
  flows: { byProfile: { bike: 25, car: 12 }, byCorridor: { spuistraat: 37 } },
}) as unknown as NormalizedLiveFrame;

const fullFrame = (tick: number): NormalizedLiveFrame => ({
  tick,
  renderTick: tick,
  loop: 0,
  agents: [],
  fidelity: "full",
  flows: { byProfile: { bike: 25, car: 12 }, byCorridor: { spuistraat: 37 } },
}) as unknown as NormalizedLiveFrame;

const origDoc = globalThis.document;
const origRaf = globalThis.requestAnimationFrame;
const origCancel = globalThis.cancelAnimationFrame;

afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(globalThis, { document: origDoc, requestAnimationFrame: origRaf, cancelAnimationFrame: origCancel });
});

function setup(ui: TrafficHeatmapUi = {}) {
  const ctx = makeCtx();
  const pane = makeEl("div", ctx);
  const space = makeEl("div", ctx);
  const canvas = makeEl("canvas", ctx);
  pane.append(space);
  space.append(canvas);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Object.assign(globalThis, {
    document: {
      documentElement: { dataset: { theme: "dark" } },
      createElement: (tag: string) => makeEl(tag, ctx),
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  const heatmap = createStreetTrafficHeatmap(
    canvas as unknown as HTMLCanvasElement,
    makeScene(),
    ui,
    () => {},
  );
  const overlay = space.querySelector(".traffic-heatmap-canvas")!;
  const banner = pane.querySelector(".traffic-jump-banner")!;
  return { heatmap, pane, overlay, banner, ctx };
}

describe("createStreetTrafficHeatmap", () => {
  test("hides and clears the overlay immediately when a coarse jump lands with no heatmap enabled, even paused or zoomed", () => {
    const { heatmap, pane, overlay, banner, ctx } = setup({});
    const cam = makeCamera(2.4);

    // Mid-jump: coarse traffic overlay is shown while skipping.
    heatmap.observe(coarseFrame(1200), sampleWalkers, sampleVehicles);
    heatmap.draw(cam, 1);
    assert.equal(overlay.hidden, false);
    assert.equal(pane.dataset["trafficJump"], "coarse");
    assert.ok(ctx.strokeCalls > 0);

    // Jump lands at 17:30 with no camera motion (paused or before next draw): must hide immediately, not for one picture.
    const clearsBefore = ctx.clearCalls;
    const strokesBefore = ctx.strokeCalls;
    heatmap.observe(fullFrame(1680), sampleWalkers, sampleVehicles);
    assert.equal(overlay.hidden, true, "overlay canvas must hide immediately on landing");
    assert.equal(banner.hidden, true, "jump banner must hide immediately on landing");
    assert.equal(pane.dataset["trafficJump"], undefined);
    assert.equal(pane.dataset["heatmapLayers"], "");
    assert.ok(ctx.clearCalls > clearsBefore, "overlay canvas pixels must be cleared on hide");

    // Redrawing with the same camera (paused) or a zoomed camera must never show a line again.
    heatmap.draw(cam, 1);
    heatmap.draw(makeCamera(4.8), 1);
    assert.equal(overlay.hidden, true);
    assert.equal(ctx.strokeCalls, strokesBefore);

    // Reset / city change mid-jump (null frame) also hides and clears immediately.
    heatmap.observe(coarseFrame(1400), sampleWalkers, sampleVehicles);
    heatmap.draw(cam, 1);
    assert.equal(overlay.hidden, false);
    heatmap.observe(null, [], []);
    assert.equal(overlay.hidden, true);
    assert.equal(pane.dataset["heatmapLayers"], "");
    heatmap.dispose();
  });

  test("keeps the overlay visible before, during, and after a jump when the visitor switched Traffic on", () => {
    const ui: TrafficHeatmapUi = { showTraffic: true };
    const { heatmap, pane, overlay, ctx } = setup(ui);
    const cam = makeCamera(2.4);

    heatmap.observe(fullFrame(600), sampleWalkers, sampleVehicles);
    heatmap.draw(cam, 1);
    assert.equal(overlay.hidden, false);
    assert.ok(ctx.strokeCalls > 0);

    heatmap.observe(coarseFrame(1200), sampleWalkers, sampleVehicles);
    heatmap.draw(cam, 1);
    assert.equal(overlay.hidden, false);

    heatmap.observe(fullFrame(1680), sampleWalkers, sampleVehicles);
    heatmap.draw(cam, 1);
    assert.equal(overlay.hidden, false);

    // Turning the heatmap off during handoff hides it and clears handoff state immediately.
    ui.showTraffic = false;
    heatmap.syncUi();
    assert.equal(overlay.hidden, true);
    assert.equal(pane.dataset["trafficJump"], undefined);
    heatmap.dispose();
  });
});
