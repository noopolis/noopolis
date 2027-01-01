import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { pinLook, pinnedLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { citySolids, fixtureContact, type MeshFace, type PlacedFixture } from "../../../shared/layout/index.ts";
import { asMesh, loadedPeople, requestLibrary, type CityMesh } from "../../../shared/three/index.ts";
import { RESIDENT_SCALE, ROAD_Y } from "../layout/city-map-levels.ts";
import { boxOverlap } from "../layout/street-box-overlap.ts";
import { placeRiders } from "../layout/street-cycle-riders.ts";
import { crowdClock } from "../layout/street-walk-pace.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { placeLabel, syncAbsentSeats, unroutedWarning } from "./street-live-helpers.ts";
import { streetLive } from "./street-live.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetCut } from "./street-playback-types.ts";

// A kitchen floor whose fridge door is drawn as two figures, shut and open, and a resident at rest at the fridge.
function kitchenAt(pose: Partial<StreetPose>): ReadonlySet<string> | undefined {
  const fridge: PlacedFixture = { name: "fridge", at: [1, .14, -2], heading: Math.PI / 2, scale: [1, 1, 1], id: "0.4:kit/fridge" };
  const cold = fixtureContact("fridge", "use", [1, .14, -2], fridge.heading, fridge.scale);
  assert.ok(cold);
  const door = (state: string): MeshFace => ({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], paint: { rgb: [1, 1, 1], css: "#fff", emissive: false }, owner: null, figure: `${fridge.id}/${state}` });
  const drawn = citySolids();
  drawn.faces.push(door("on"), door("off"));
  const mesh = asMesh(drawn);
  const overlay = { id: "home", first: 0, end: 0, layers: [{ mesh, alpha: 1, floor: 0 }], inside: { index: 0, fixtures: [fridge] } } as unknown as StreetCut;
  const resident = { id: "julian", at: cold, inside: { id: "home", floor: 0 }, ...pose } as unknown as StreetPose;
  syncAbsentSeats(overlay, { agents: [] } as unknown as NormalizedLiveFrame, new Map([["julian", resident]]), new WeakMap<CityMesh, Set<string>>());
  return overlay.layers[0]?.hidden;
}

test("a resident at rest at the fridge opens its door, though everyone on foot walks in mode walk", () => {
  const hidden = kitchenAt({ mode: "walk" });
  assert.ok(hidden && [...hidden].every((id) => id.endsWith("/off")) && hidden.size === 1, "the open door shows and the shut one hides");
});

test("a resident walking past the fridge leaves it shut", () => {
  const hidden = kitchenAt({ mode: "walk", moving: true });
  assert.ok(hidden && [...hidden].every((id) => id.endsWith("/on")) && hidden.size === 1);
});

test("the missing route warning names places as people do, never by their internal ids", () => {
  const city = {
    places: new Map([["hackescher-markt", { name: "Hackescher Markt" }]]),
    buildings: new Map(),
    transit: { hubs: new Map([["hub-hauptbahnhof", { name: "Berlin Hauptbahnhof" }]]) },
  } as unknown as Pick<StreetScene, "places" | "buildings" | "transit">;
  const warning = unroutedWarning(city, { mode: "walk", from: "hackescher-markt", to: "hub-hauptbahnhof" });
  assert.equal(warning, "No mapped walk route from Hackescher Markt to Berlin Hauptbahnhof");
  assert.equal(placeLabel(city, "hub-alexanderplatz"), "Alexanderplatz");
  assert.equal(placeLabel(city, "museum-island"), "Museum island");
  assert.doesNotMatch(warning, /hub-|-/);
});

test("streetLive passes library-spaced cyclist places to road traffic in Detailed look only", async () => {
  requestLibrary();
  for (let i = 0; i < 400 && !loadedPeople(); i++) await new Promise((r) => setTimeout(r, 10));
  const loaded = loadedPeople();
  assert.ok(loaded, "library people loaded");
  const g = globalThis as { document?: unknown; getComputedStyle?: unknown; matchMedia?: unknown };
  const prevDoc = g.document, prevStyle = g.getComputedStyle, prevMedia = g.matchMedia;
  const stubEl = () => ({ className: "", textContent: "", dataset: {} as Record<string, string>, style: {} as Record<string, string>, closest: () => null, getContext: () => null, setAttribute() {}, append() {}, querySelector: () => null, remove() {}, addEventListener() {}, removeEventListener() {}, isConnected: false });
  const pane = stubEl();
  g.document = { createElement: stubEl };
  g.getComputedStyle = () => ({ fontFamily: "sans-serif" });
  g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const savedLook = pinnedLook();
  const canvas = standInCanvas({ parentElement: pane as unknown as HTMLElement, width: 800, height: 600, getContext: () => null });
  const reader = { dispose() {}, open: async () => ({ anisotropy: 1, dispose() {} }) };
  const { Crowd } = loaded;
  const CrowdCtor = Crowd as unknown as new (...args: unknown[]) => InstanceType<typeof Crowd>;
  const crowd = new CrowdCtor(loaded.data, {}, { compileAsync: () => Promise.resolve(), domElement: canvas }, {}, reader);
  const eye = { right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 800, h: 600, perspective: { eye: [0, 0, 0], focal: 900, near: .1, far: 900 } } as never;
  for (let i = 0; i < 200; i++) {
    if (!crowd.emit([], eye, 1, [], null)) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  try {
    const project = validateSociety(amsterdamSociety());
    const scale = 0.73, dm = 1 / CITY_UNIT, laneZ = 0.56 * scale;
    const nodes: number[] = [], links: number[] = [];
    for (let i = 0; i <= 10; i++) { nodes.push(i * 50, 0); if (i) links.push(i - 1, i); }
    const traffic = { driveSide: "right" as const, signals: [], places: {}, road: { nodes: nodes.join(","), links: links.join(",") } };
    const flow = { from: 0, every: 60, counts: { car: Array.from({ length: 16 }, () => 40) } };
    const cycleLinks = [0, 1, 2].flatMap((slot) => [120, laneZ, 360, laneZ, 12, 0, 0, 0, slot]);
    const city = {
      id: "amsterdam", mapCity: "amsterdam", bounds: [-500, 500, -500, 500], residentScale: RESIDENT_SCALE, bodyScale: scale,
      buildings: new Map(), places: new Map(), paths: [], streetPaths: { stops: {} }, streetRouter: { route: () => [] },
    } as never;
    const walkers = {
      prepareCrowd: function* () {},
      *prepareSteps({ vehicles }: { vehicles: readonly unknown[] }) {
        yield;
        return { robots: [], vehicles, dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 };
      },
    } as never;
    const camera = { w: 800, h: 600, ox: 400, oy: 300, scale: 0.5, right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], anchor: [250, 0, 0], project: () => ({ x: 400, y: 300, depth: 0 }) } as never;
    const runLook = (look: "detailed" | "current" | "pixel") => {
      pinLook(look);
      const live = streetLive(canvas, city, project, (() => ({ at: [0, 0, 0], heading: 0 })) as never, walkers);
      try {
        let hits = 0;
        const posByFrame: string[] = [];
        for (let f = 0; f < 40; f++) {
          const t = f * (1 / 15 / 15), cClock = crowdClock(t, 15);
          live.set({ tick: Math.floor(t), renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, agents: [], vehicles: [], traffic, cycleLinks, flows: { byProfile: {}, byCorridor: {}, through: flow } });
          live.traffic(undefined, camera);
          const cars = live.drawnVehicles.filter((v) => v.id?.startsWith("flow/") && ((v as { alpha?: number }).alpha ?? 1) === 1);
          posByFrame.push(cars.map((c) => `${c.id}:${c.at![0]!.toFixed(2)},${c.at![2]!.toFixed(2)}`).join(";"));
          const riders: [number, number, number][] = [];
          placeRiders({ rows: cycleLinks, bounds: [-1e4, 1e4, -1e4, 1e4], clock: cClock, residentScale: RESIDENT_SCALE, y: ROAD_Y, library: look === "detailed", maxTotal: 20000 }, (at) => riders.push([at[0]!, at[2]!, at[3]!]));
          for (const car of cars) {
            const ch = car.heading ?? 0, cx = car.at![0]!, cz = car.at![2]!, cc = Math.cos(ch), cs = Math.sin(ch);
            for (const [rx, rz, rh] of riders) {
              if (boxOverlap(cx, cz, cc, cs, 4.5 * dm / 2, 1.88 * dm / 2, rx, rz, Math.cos(rh), Math.sin(rh), 1.75 * dm / 2, .56 * dm / 2, 0) > 1e-6) hits++;
            }
          }
        }
        return { hits, posByFrame };
      } finally { live.dispose(); }
    };
    const detailed = runLook("detailed"), current = runLook("current"), pixel = runLook("pixel");
    assert.equal(detailed.hits, 0, "Detailed look moving cars avoid library-spaced cyclists");
    assert.equal(current.hits, 0, "Default look moving cars avoid unspaced cyclists");
    assert.deepEqual(pixel.posByFrame, current.posByFrame, "Pixel and Default look road traffic stay identical");
    assert.notDeepEqual(detailed.posByFrame, current.posByFrame, "Detailed look road traffic reacts to library-spaced cyclists");
  } finally {
    crowd.dispose();
    pinLook(savedLook);
    g.document = prevDoc;
    g.getComputedStyle = prevStyle;
    g.matchMedia = prevMedia;
  }
});
