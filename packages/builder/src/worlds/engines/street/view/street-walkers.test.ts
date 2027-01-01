import { benchmarkTimer } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it, vi } from "vitest";
import { cityHome, compileProject, validateSociety } from "@noopolis/model";
import { pinLook, pinnedLook } from "../../../core/index.ts";
import { amsterdamSociety, romeSociety } from "../../../../simulation/cities/index.ts";
import {
  engineModule, liveSessionFiles, recordedTick, sessionInput, type LiveSession, type SessionInput,
} from "../../../../simulation/live/index.ts";
import { cityMesh, robotBodyFrame, trafficInstances } from "../../../shared/three/index.ts";
import { DOT_INSTANCE_FLOATS, eyeCamera, FIGURE_RING, sceneCamera } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { countRecordedCohortWalkers } from "./street-live.ts";
import * as plazas from "../layout/street-square-life.ts";
import * as placement from "../layout/street-crowd-placement.ts";
import { createStreetWalkers } from "./street-walkers.ts";

describe("street walkers LOD and crowd assembly", () => {
  const project = validateSociety(amsterdamSociety());
  const city = cityMapScene(project, false, false);
  const walkers = createStreetWalkers(city, project);
  /** Draws an instant until everyone in it has their place: a frame works out the room beside some of the walks only,
   *  and no crowd is kept before all of it is known. */
  const settle = (input: Parameters<typeof walkers.prepare>[0]): void => {
    for (let frames = 0; walkers.prepare(input).coming; frames++) assert.ok(frames < 2000, "the crowd never settles");
  };

  it("draws walkers as far dots at 100% and 400% zoom and as individual 3D robots at street zoom", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const cam400 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 4, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const streetCamera = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 40, orbitPan: { x: 0, y: 0 } }, 1280, 800);

    const sampleCrowd = { at: { "dam-square": 40 }, travelling: 600 };
    const at100 = walkers.prepare({
      camera: cam100, walkers: [], crowd: sampleCrowd, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(at100.drawnWalkers > 200, `expected >200 drawn walkers at 100% (got ${at100.drawnWalkers})`);
    assert.equal(at100.drawnDots, at100.drawnWalkers);
    assert.equal(at100.drawnRobots, 0);
    assert.ok(at100.dots && at100.dots.count === at100.drawnDots);

    const at400 = walkers.prepare({
      camera: cam400, walkers: [], crowd: sampleCrowd, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(at400.drawnDots > 0, `expected dots at 400% (got ${at400.drawnDots})`);
    assert.equal(at400.drawnRobots, 0);
    assert.ok(at400.drawnWalkers < at100.drawnWalkers, "view culling drops off-screen walkers when zoomed in");

    const street = walkers.prepare({
      camera: streetCamera, walkers: [], crowd: { at: {}, travelling: 2000 }, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.equal(street.drawnDots, 0, "street zoom draws bodies");
    assert.ok(street.drawnRobots > 0);
    assert.equal(street.drawnRobots, street.drawnWalkers);
  });

  it("reuses the same subpixel dots only for the same view and clock", t => {
    const place = vi.spyOn(placement, "placeVisibleCrowd");
    t.onTestFinished(() => place.mockRestore());
    const camera = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: .16, orbitPan: { x: 0, y: 0 } }, 1440, 900);
    const input = { camera, walkers: [], crowd: { at: {}, travelling: 3000 }, recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null };
    settle(input);
    walkers.prepare({ ...input, renderTick: 9 });
    place.mockClear();
    const first = walkers.prepare(input).dots!;
    const dots = first.data.slice();
    assert.deepEqual(walkers.prepare(input).dots!.data, dots);
    assert.equal(place.mock.calls.length, 1);
    walkers.prepare({ ...input, renderTick: 11 });
    walkers.prepare({ ...input, camera: { ...camera, ox: camera.ox + 5 } });
    walkers.prepare({ ...input, crowd: { at: {}, travelling: 2400 } });
    assert.equal(place.mock.calls.length, 4);
  });

  it("holds the same street crowd below an eye and releases it on movement or a change of square", t => {
    const lanes = vi.spyOn(placement, "placeVisibleCrowd"), squares = vi.spyOn(plazas, "squareOccupants");
    t.onTestFinished(() => { lanes.mockRestore(); squares.mockRestore(); });
    const camera = eyeCamera([0, 15, 5], 0, .45, 54, 1440, 900);
    const input = { camera, walkers: [], crowd: { at: {}, travelling: 3000 }, recordedCohortMoving: 0, renderTick: 11, overlay: undefined, selectedId: null };
    settle(input);
    walkers.prepare({ ...input, renderTick: 10 });
    lanes.mockClear(); squares.mockClear();
    const first = walkers.prepare(input), bodies = first.robots.slice(), dots = first.dots?.data.slice();
    const held = walkers.prepare(input);
    assert.deepEqual(held.robots, bodies);
    assert.deepEqual(held.dots?.data, dots);
    assert.equal(held.drawnWalkers, first.drawnWalkers);
    assert.equal(lanes.mock.calls.length, 1);
    assert.equal(squares.mock.calls.length, 1);
    walkers.prepare({ ...input, camera: eyeCamera([1, 15, 5], 0, .45, 54, 1440, 900) });
    walkers.prepare({ ...input, crowd: { at: { park: 5 }, travelling: 3000 } });
    assert.equal(lanes.mock.calls.length, 3);
    assert.equal(squares.mock.calls.length, 3);
  });

  it("draws thousands of crowd dots in the overview", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    // Warm lazy index first.
    walkers.prepare({
      camera: cam100, walkers: [], crowd: { at: {}, travelling: 5000 }, recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null,
    });
    const timer = benchmarkTimer();
    const res = walkers.prepare({
      camera: cam100, walkers: [], crowd: { at: {}, travelling: 5000 }, recordedCohortMoving: 0, renderTick: 11, overlay: undefined, selectedId: null,
    });
    const elapsed = timer?.();
    assert.ok(res.drawnDots > 3000, `expected >3000 dots in overview (got ${res.drawnDots})`);
    if (elapsed !== undefined) assert.ok(elapsed < 25, `5,000-dot assembly took ${elapsed.toFixed(2)} ms`);
  });

  it("keeps a nearby face in view when the feet leave the frame and hides the viewer", () => {
    const camera = eyeCamera([0, 1, 0], 0, 0, 64, 1280, 720);
    Object.assign(camera.perspective!, { viewer: "own", walkingTo: [0, 1, 0] });
    const result = walkers.prepare({
      camera, walkers: [{ id: "own", at: [0, .33, -3] }, { id: "near", at: [0, .33, -.55] }],
      crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null,
    });
    assert.deepEqual(result.robots.map(p => p.id), ["near"]);
    assert.equal(result.drawnDots, 0);
  });

  it("retains a visible face at arm’s length even when the eye is not following anyone", t => {
    pinLook("detailed"); t.onTestFinished(() => pinLook(null));
    const result = walkers.prepare({ camera: eyeCamera([0, 1, 0], 0, 0, 48, 1440, 900), walkers: [{ id: "near", at: [0, .33, -.55] }, { id: "behind", at: [0, .33, 1] }], crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null });
    assert.deepEqual(result.robots.map(p => p.id), ["near"]);
  });

  it("keeps a cyclist in a face close-up when the wheel contact is below the picture", () => {
    const result = walkers.prepare({ camera: eyeCamera([0, 1.04, 0], 0, 0, 26, 1280, 960), walkers: [], library: { unit: 1 / 2.4, wears: () => true }, cycleLinks: new Float32Array([0, -1.2, 0, -.7, 1, 0, 0, 0, 0]), crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null });
    assert.ok(result.robots.some(p => p.mode === "cycle"));
  });

  it("culls walkers behind an eye-level camera", () => {
    const camera = eyeCamera([0, 2, 2], 0, 0, 50, 1440, 900);
    const result = walkers.prepare({
      camera, walkers: [{ id: "in-front", at: [0, 0, -6] }, { id: "behind", at: [0, 0, 6] }],
      crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null,
    });
    assert.equal(result.drawnWalkers, 1);
    assert.deepEqual(result.robots.map((pose) => pose.id), ["in-front"]);
  });

  it("draws each walker on a street-level eye by its own depth: bodies near, dots down the street", () => {
    const camera = eyeCamera([0, 2, 2], 0, 0, 50, 1440, 900), focal = camera.perspective!.focal;
    // Real maps use the body scale for drawing and the street scale for travel and spacing.
    assert.equal(city.bodyScale, PEOPLE_SCALE);
    const ahead = Array.from({ length: 58 }, (_, i) => 5 + i * 4);
    const result = walkers.prepare({
      camera, walkers: ahead.map((d) => ({ id: "w" + d + ".crowd", at: [0, 0, 2 - d] })),
      crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null,
    });
    const tall = (d: number): number => 1.2 * PEOPLE_SCALE * focal / d;
    const bodies = new Set(result.robots.map((pose) => pose.id));
    assert.equal(result.drawnWalkers, ahead.length);
    for (const d of ahead) {
      if (tall(d) >= 13) assert.ok(bodies.has("w" + d + ".crowd"), d + " units ahead stands " + tall(d).toFixed(1) + " px: a body");
      if (tall(d) <= 8) assert.ok(!bodies.has("w" + d + ".crowd"), d + " units ahead stands " + tall(d).toFixed(1) + " px: a dot");
    }
    // A far figure stands as tall as the body it stands in for.
    const dots = result.dots!;
    for (let i = 0; i < dots.count; i++) {
      const z = dots.data[i * 10 + 2]!, size = dots.data[i * 10 + 3]!;
      assert.ok(Math.abs(size - tall(2 - z)) < 1e-3, "a figure " + (2 - z) + " units ahead is " + size.toFixed(1) + " px, its body " + tall(2 - z).toFixed(1));
    }
    assert.ok(result.drawnDots > 0 && result.drawnRobots > 0 && result.drawnRobots < ahead.length / 2,
      result.drawnRobots + " bodies and " + result.drawnDots + " dots");
  });

  it("draws more than the old 5,000-person cap when the crowd fills the overview", () => {
    const camera = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1440, 900);
    const result = walkers.prepare({
      camera, walkers: [], crowd: { at: {}, travelling: 20_000 }, recordedCohortMoving: 0,
      renderTick: 11, overlay: undefined, selectedId: null,
    });
    assert.ok(result.drawnDots > 5_000 && result.drawnDots <= 20_000, `drew ${result.drawnDots} crowd dots`);
  });

  it("records identical outcomes with a fixed overview and a camera panning across the morning crowd", async () => {
    const dir = await mkdtemp(join(tmpdir(), "noopolis-crowd-replay-"));
    try {
      const file = join(dir, "engine.mjs");
      await writeFile(file, engineModule());
      const { createSession } = await import(pathToFileURL(file).href) as { createSession(input: SessionInput): LiveSession };
      // Each seek replays recorded counter actions. Start just before the eight observed ticks around 08:00.
      const rushProject = { ...project, liveSession: { ...project.liveSession, startMinute: 479 } };
      const input = sessionInput(compileProject(rushProject, liveSessionFiles));
      const minutesPerTick = input.minutesPerTick;
      assert.ok(minutesPerTick);
      const start = Math.round((480 - input.settings.startMinute) / minutesPerTick);
      const record = (pan: boolean) => {
        const session = createSession(input);
        assert.ok(session.seekCoarse);
        session.seekCoarse(start - 4);
        const view = createStreetWalkers(city, project);
        const outcomes: string[] = [], dots: number[] = [];
        for (let i = 0; i < 8; i++) {
          const step = session.step();
          const pose = pan ? { ...cityHome, zoom: 4, orbitPan: { x: 120 * i, y: 80 } }
            : { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } };
          const camera = sceneCamera(city.bounds, city.height, pose, 1440, 900);
          const frame = view.prepare({ camera, walkers: [], crowd: step.frame.crowd, recordedCohortMoving: 0,
            renderTick: step.frame.tick, overlay: undefined, selectedId: null });
          dots.push(frame.drawnDots);
          outcomes.push(recordedTick(step));
        }
        return { outcomes, dots };
      };
      const fixed = record(false), panned = record(true);
      assert.notDeepEqual(fixed.dots, panned.dots);
      assert.deepEqual(fixed.outcomes, panned.outcomes);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }, 180_000);

  it("draws far dots for riders inside vehicles using passenger lists and numeric rider counts", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const res = walkers.prepare({
      camera: cam100,
      walkers: [],
      vehicles: [
        { id: "tram-1", mode: "tram", at: [0, 0.35, 0], heading: 0, scale: 0.7, passengers: ["day-workers-planner.1"], riderCount: 12 },
        { id: "car-1", mode: "drive", at: [10, 0.35, 5], heading: 0, scale: 0.7, driver: project.people[0]!.id, parked: false },
      ],
      crowd: undefined,
      recordedCohortMoving: 0,
      renderTick: 0,
      overlay: undefined,
      selectedId: null,
    });
    assert.equal(res.drawnDots, 13, "12 tram riders + 1 moving car driver drawn as far dots");
    assert.equal(res.drawnWalkers, 13);
    assert.equal(res.drawnRobots, 0);
  });

  it("subtracts moving recorded cohort drivers once (not twice) from pedestrian crowd placement", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    // 40 moving recorded cohort road drivers + 10 moving recorded cohort walkers + 50 unrecorded walkers
    // -> travelling = 100, byProfile = { car: 25, van: 8, taxi: 7, walk: 60 }.
    const agents = [
      ...Array.from({ length: 25 }, (_, i) => ({ id: `rush-drivers.${i}`, moving: true, mode: "car" })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `delivery-vans.${i}`, moving: true, mode: "van" })),
      ...Array.from({ length: 7 }, (_, i) => ({ id: `city-taxis.${i}`, moving: true, mode: "taxi" })),
      ...Array.from({ length: 10 }, (_, i) => ({ id: `commuters.${i}`, moving: true, mode: "walk" })),
      { id: "named-walker", moving: true, mode: "walk" },
    ];
    const recordedCohortMoving = countRecordedCohortWalkers(agents);
    assert.equal(recordedCohortMoving, 10, "excludes moving car/van/taxi cohort drivers from recordedCohortMoving");
    const crowd = { at: {}, travelling: 100, byProfile: { car: 25, van: 8, taxi: 7, walk: 60 } };
    const actual = walkers.prepare({
      camera: cam100, walkers: [], crowd, recordedCohortMoving, renderTick: 100, overlay: undefined, selectedId: null,
    });
    const doubleSubtracted = walkers.prepare({
      camera: cam100, walkers: [], crowd, recordedCohortMoving: 50, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(
      actual.drawnWalkers > doubleSubtracted.drawnWalkers + 20,
      `moving cohort drivers are subtracted once, not twice (${actual.drawnWalkers} vs double-subtracted ${doubleSubtracted.drawnWalkers})`,
    );
  });

  it("never scatters anonymous crowd figures inside an opened residential house cutaway", () => {
    const house = [...city.buildings.values()].find((b) => b.kind === "house");
    assert.ok(house, "sample city has a residential house");
    const camClose = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 6, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, [house.x, house.shell.base, house.z]);
    const res = walkers.prepare({
      camera: camClose,
      walkers: [],
      crowd: { at: { [house.id]: 12 }, travelling: 0 },
      recordedCohortMoving: 0,
      renderTick: 0,
      overlay: { id: house.id, first: 0, end: 0, amount: 1, layers: [], focus: { floor: house.shell.base, ring: [] } },
      selectedId: null,
    });
    assert.equal(res.robots.filter((r) => String(r.id).startsWith("crowd-at.")).length, 0);
    assert.equal(res.drawnWalkers, 0);
  });
});

it("shares the fades down a Roman street without losing a walker or changing the other looks", () => {
  const project = romeSociety(), city = cityMapScene(project, false, false, undefined, false), walkers = createStreetWalkers(city, project);
  const camera = eyeCamera([0, 1, 0], 0, 0, 56, 1280, 800), focal = camera.perspective!.focal;
  const line = Array.from({ length: 160 }, (_, i) => ({ id: "crowd." + i, mode: "walk", scale: PEOPLE_SCALE, at: [0, .33, -1.2 * PEOPLE_SCALE * focal / (8.01 + i * .031)] }));
  const draw = (look: "current" | "pixel" | "detailed") => {
    pinLook(look);
    const frame = walkers.prepare({ camera, walkers: line, crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null });
    assert.equal(frame.drawnDots, line.length);
    assert.deepEqual(frame.robots.map((p) => p.id), line.map((p) => p.id));
    if (look === "detailed") {
      const people = trafficInstances(frame.robots, "roman", {}, undefined, () => "person");
      const parts = robotBodyFrame(camera, cityMesh(), null, people, Infinity).traffic!;
      assert.deepEqual(parts.map((part) => part.id), line.map((p) => p.id));
      assert.equal(new Set(parts.map((part) => part.mesh)).size, 1);
      assert.ok(parts.every((part, i) => part.palette === people[i]!.body!.look!.palette));
    }
    return frame.robots.map((p) => p.alpha ?? 1);
  };
  const saved = pinnedLook();
  try {
    const current = draw("current"), detailed = draw("detailed");
    assert.deepEqual(draw("pixel"), current);
    assert.equal(new Set(current).size, line.length);
    assert.ok(new Set(detailed).size <= 32);
    assert.ok(detailed.every((a, i) => a > 0 && a < 1 && Math.abs(a - current[i]!) <= 1 / 64));
  } finally { pinLook(saved); }
});

it("leaves space between the visitors at midday in Amsterdam", async () => {
  const { loadEngine } = await import("../../../../simulation/world/world-test-support.ts");
  const project = validateSociety(amsterdamSociety());
  const noon = { ...project, liveSession: { ...project.liveSession, startMinute: 780 } };
  const { createSession } = await loadEngine(), session = createSession(sessionInput(compileProject(noon, liveSessionFiles)));
  const city = cityMapScene(noon, false, true), walkers = createStreetWalkers(city, noon);
  const camera = sceneCamera(city.frame ?? city.bounds, city.height, { ...cityHome, zoom: 1, yaw: -.56, tilt: .56, orbitPan: { x: 0, y: 0 } }, 1440, 900);
  session.step();
  session.step();
  const { frame } = session.step();
  const { far = [] } = walkers.prepare({ camera, walkers: [], library: { unit: 1 / 2.4, wears: () => true }, crowd: frame.crowd,
    walkLinks: frame.walkLinks, cycleLinks: frame.cycleLinks, tickSeconds: frame.tickSeconds, minute: 780,
    recordedCohortMoving: 0, renderTick: frame.tick, overlay: undefined, selectedId: null });
  const cells = new Map<string, number>();
  for (const { x, z } of far) {
    const key = [x, z].map((v) => Math.floor(v * 2.4 / 10)).join();
    cells.set(key, (cells.get(key) ?? 0) + 1);
  }
  assert.ok(far.length > 1_000);
  assert.ok(Math.max(...cells.values()) <= 24);
}, 60_000);

it("avoids JSON serialization while moving a street camera in automatic mode", t => {
  vi.stubGlobal("location", { search: "" });
  const project = romeSociety(), city = cityMapScene(project, false, false, undefined, false), walkers = createStreetWalkers(city, project);
  const crowd = { at: { "forum-romanum": 40, colosseum: 25 }, travelling: 800 };
  walkers.prepare({ camera: eyeCamera([0, 1.6, 5], 0, 0, 56, 390, 844), walkers: [], crowd, recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null });
  const stringify = vi.spyOn(JSON, "stringify");
  t.onTestFinished(() => { vi.unstubAllGlobals(); stringify.mockRestore(); });
  for (let i = 1; i <= 3; i++) {
    const camera = eyeCamera([i * 0.2, 1.6, 5], 0.04 * i, 0, 56, 390, 844);
    walkers.prepare({ camera, walkers: [], crowd, recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null });
  }
  assert.equal(stringify.mock.calls.length, 0);
});

it("culls nearby off-screen side walkers on a narrow phone while keeping a centered face whose feet leave the bottom", t => {
  pinLook("detailed");
  t.onTestFinished(() => pinLook(null));
  const project = romeSociety(), city = cityMapScene(project, false, false, undefined, false), walkers = createStreetWalkers(city, project);
  const camera = eyeCamera([0, 1, 0], 0, 0, 48, 390, 844);
  const result = walkers.prepare({
    camera,
    walkers: [
      { id: "center-near", at: [0, .33, -.55] },
      { id: "side-offscreen", at: [.48, .33, -.55] },
    ],
    crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null,
  });
  assert.deepEqual(result.robots.map(p => p.id), ["center-near"]);
});

it("fades out sub-pixel aerial crowds smoothly in detailed views, uses neutral grey figures closer in, and leaves plain looks unchanged", t => {
  const project = validateSociety(amsterdamSociety()), city = cityMapScene(project, false, false), walkers = createStreetWalkers(city, project);
  const base = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
  const makeInput = (k: number) => ({
    camera: { ...base, scale: base.scale * k }, walkers: [],
    vehicles: [{ id: "tram-1", mode: "tram", at: [0, 0.35, 0], heading: 0, scale: 0.7, passengers: ["day-workers.1"], riderCount: 6 }],
    crowd: { at: { "dam-square": 20 }, travelling: 400 },
    recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null,
  });
  const saved = pinnedLook(); t.onTestFinished(() => pinLook(saved));
  const figureAlpha = (d: NonNullable<ReturnType<typeof walkers.prepare>["dots"]>) => {
    for (let i = 0; i < d.count; i++) if (d.data[i * DOT_INSTANCE_FLOATS + 9] === FIGURE_RING) return d.data[i * DOT_INSTANCE_FLOATS + 7]!;
    return 0;
  };
  pinLook("detailed");
  const far = walkers.prepare(makeInput(0.5));
  for (let i = 0; i < (far.dots?.count ?? 0); i++) {
    const ring = far.dots!.data[i * DOT_INSTANCE_FLOATS + 9]!;
    assert.ok(ring !== 0 && ring !== FIGURE_RING, "whole-city overview fades out sub-pixel anonymous walkers");
  }
  const early = walkers.prepare(makeInput(3)), aEarly = early.dots ? figureAlpha(early.dots) : 0;
  const mid = walkers.prepare(makeInput(6)), aMid = mid.dots ? figureAlpha(mid.dots) : 0;
  assert.ok(aEarly > 0 && aEarly < aMid && aEarly < 0.35, `smooth fade-in without step (early=${aEarly}, mid=${aMid})`);
  let figures = 0;
  for (let i = 0; i < (mid.dots?.count ?? 0); i++) {
    const o = i * DOT_INSTANCE_FLOATS, ring = mid.dots!.data[o + 9]!;
    assert.notEqual(ring, 0, "no unmarked neon group dots in detailed mid-zoom crowd");
    if (ring === FIGURE_RING) {
      figures++;
      const r = mid.dots!.data[o + 4]!, g = mid.dots!.data[o + 5]!, b = mid.dots!.data[o + 6]!;
      assert.ok(b >= r && Math.max(r, g, b) - Math.min(r, g, b) < 0.12, "true-mean neutral street-grey coat color");
    }
  }
  assert.ok(figures > 50, "mid-zoom detailed crowd fades in neutral figures before library loads");
  for (const plain of ["current", "pixel"] as const) {
    pinLook(plain);
    const res = walkers.prepare(makeInput(0.5));
    assert.ok(res.dots && res.dots.count > 300, `${plain} keeps full aerial crowd and unnamed tram riders`);
    for (let i = 0; i < res.dots.count; i++) assert.notEqual(res.dots.data[i * DOT_INSTANCE_FLOATS + 9], FIGURE_RING);
  }
});
