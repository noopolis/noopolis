import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import type { CityMesh } from "../../../shared/three/index.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetActions, StreetUi } from "./street-view-types.ts";
import { bindStreetWorldInput } from "./street-world-input.ts";

class StubEl {
  dataset: Record<string, string> = {};
  hidden = false;
  classList = { add() {}, remove() {} };
  addEventListener(): void {}
  querySelectorAll(): StubEl[] { return []; }
  closest(): null { return null; }
  setAttribute(): void {}
}

test("noopolis:camera-pose updates anchor, angles, zoom and redraws while cancelling active motion", () => {
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  class StubCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
  }
  const win = {
    addEventListener(type: string, fn: (e: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatchEvent(e: { type: string }) {
      for (const fn of listeners.get(e.type) ?? []) fn(e);
      return true;
    },
  };
  Object.assign(globalThis, { window: win, CustomEvent: StubCustomEvent });
  try {
    const ui: StreetUi = {
      focus: "soc",
      selected: null,
      yaw: 0,
      tilt: 0.4,
      zoom: 2,
      orbitPan: { x: 25, y: -10 },
      cityAnchor: [0, 0, 0],
    };
    let draws = 0, tourStops = 0, followStops = 0, flightCancels = 0;
    const abort = new AbortController();
    bindStreetWorldInput({
      space: new StubEl() as unknown as HTMLElement,
      pane: new StubEl() as unknown as HTMLElement,
      tools: new StubEl() as unknown as HTMLElement,
      planToggle: new StubEl() as unknown as HTMLElement,
      signal: abort.signal,
      project: { id: "soc", name: "Soc", teams: [], people: [] } as unknown as Society,
      city: {} as unknown as StreetScene,
      ui,
      actions: {} as unknown as StreetActions,
      classic: false,
      mesh: {} as unknown as CityMesh,
      buildings: new Map(),
      places: new Map(),
      visits: { get: () => undefined, pick: () => null },
      follow: { active: false, stop: () => { followStops++; }, pick: () => false },
      shots: { mode: "sky", firstPerson: false, low: false, look: () => false, escape: () => false },
      flight: { cancel: () => { flightCancels++; } },
      tip: { showAt: () => {} },
      live: { editingStreet: false, moveCamera: () => {}, roadTap: () => false, districtAt: () => null, actorAt: () => null, trackingPose: () => undefined },
      floors: { cameraFloor: () => 0 },
      getCamera: () => undefined,
      getWorldFit: () => 1,
      getOverlay: () => null,
      getTarget: () => undefined,
      getSite: () => undefined,
      getDistrict: () => null,
      getLandmark: () => undefined,
      getTour: () => ({ stop: () => { tourStops++; } }),
      floorIndex: () => 0,
      setScope: () => {},
      go: () => false,
      open: () => {},
      closeInterior: () => false,
      up: () => false,
      fit: () => {},
      draw: () => { draws++; },
      inspectDriver: () => {},
    });

    win.dispatchEvent(new StubCustomEvent("noopolis:camera-pose", {
      detail: { cityAnchor: [128, 46, 127], yaw: -0.75, tilt: 0.05, zoom: 12.5 },
    }));

    assert.deepEqual(ui.cityAnchor, [128, 46, 127]);
    assert.equal(ui.yaw, -0.75);
    assert.equal(ui.tilt, 0.14);
    assert.equal(ui.zoom, 12.5);
    assert.deepEqual(ui.orbitPan, { x: 0, y: 0 });
    assert.equal(draws, 1);
    assert.equal(tourStops, 1);
    assert.equal(followStops, 1);
    assert.equal(flightCancels, 1);
    abort.abort();
  } finally {
    Object.assign(globalThis, { window: prevWindow, CustomEvent: prevCustomEvent });
  }
});

test("noopolis:camera-pose lifts ground-anchored targets onto hilly terrain", async () => {
  const { loadCityMap, cityMap } = await import("../layout/city-map-data.ts");
  await loadCityMap("evian");
  const map = cityMap("evian");
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  class StubCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
  }
  const win = {
    addEventListener(type: string, fn: (e: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatchEvent(e: { type: string }) {
      for (const fn of listeners.get(e.type) ?? []) fn(e);
      return true;
    },
  };
  Object.assign(globalThis, { window: win, CustomEvent: StubCustomEvent });
  try {
    const ui: StreetUi = { focus: "soc", selected: null, yaw: 0, tilt: 0.4, zoom: 2, orbitPan: { x: 0, y: 0 }, cityAnchor: [0, 0, 0] };
    const abort = new AbortController();
    bindStreetWorldInput({
      space: new StubEl() as unknown as HTMLElement,
      pane: new StubEl() as unknown as HTMLElement,
      tools: new StubEl() as unknown as HTMLElement,
      planToggle: new StubEl() as unknown as HTMLElement,
      signal: abort.signal,
      project: { id: "soc", name: "Soc", teams: [], people: [] } as unknown as Society,
      city: { mapCity: "evian" } as unknown as StreetScene,
      ui,
      actions: {} as unknown as StreetActions,
      classic: false,
      mesh: {} as unknown as CityMesh,
      buildings: new Map(),
      places: new Map(),
      visits: { get: () => undefined, pick: () => null },
      follow: { active: false, stop: () => {}, pick: () => false },
      shots: { mode: "sky", firstPerson: false, low: false, look: () => false, escape: () => false },
      flight: { cancel: () => {} },
      tip: { showAt: () => {} },
      live: { editingStreet: false, moveCamera: () => {}, roadTap: () => false, districtAt: () => null, actorAt: () => null, trackingPose: () => undefined },
      floors: { cameraFloor: () => 0 },
      getCamera: () => undefined,
      getWorldFit: () => 1,
      getOverlay: () => null,
      getTarget: () => undefined,
      getSite: () => undefined,
      getDistrict: () => null,
      getLandmark: () => undefined,
      getTour: () => null,
      floorIndex: () => 0,
      setScope: () => {},
      go: () => false,
      open: () => {},
      closeInterior: () => false,
      up: () => false,
      fit: () => {},
      draw: () => {},
      inspectDriver: () => {},
    });
    const x = -95.8, z = -8.8;
    const expected = map.groundOffset(x, z);
    assert.ok(expected > 10);
    win.dispatchEvent(new StubCustomEvent("noopolis:camera-pose", {
      detail: { cityAnchor: [x, 0.316, z], ground: true },
    }));
    assert.ok(Math.abs(ui.cityAnchor![1]! - (0.316 + expected)) < 0.15);
    abort.abort();
  } finally {
    Object.assign(globalThis, { window: prevWindow, CustomEvent: prevCustomEvent });
  }
});
