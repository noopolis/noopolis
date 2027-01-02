import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "vitest";
import { eyeCamera, projectEye, visibleGroundBounds, visibleGroundEdges, type StreetEdge } from "../../../shared/layout/index.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd, type CrowdPlaceArea } from "./street-crowd-placement.ts";

function edge(ax: number, az: number, bx: number, bz: number): StreetEdge {
  return { from: [ax, 0.33, az], to: [bx, 0.33, bz], surface: "sidewalk", length: Math.hypot(bx - ax, bz - az) };
}

describe("view-only crowd placement", () => {
  it("places only crowd members in view, deterministically from the seed, and moves them with renderTick", () => {
    const index = buildCrowdWalkIndex(
      [edge(0, 0, 50, 0), edge(50, 0, 100, 0), edge(400, 0, 500, 0)],
      [
        { id: "west-park", x: 25, y: 0.33, z: 10, halfW: 8, halfD: 8 },
        { id: "east-park", x: 450, y: 0.33, z: 10, halfW: 8, halfD: 8 },
      ],
    );
    assert.equal(index.polylines.length, 2, "connected degree-2 edges merge into one polyline");

    const collect = (bounds: readonly [number, number, number, number], seed: string, renderTick: number) => {
      const out: { id: string; x: number; z: number; moving: boolean }[] = [];
      placeVisibleCrowd({
        index,
        bounds,
        crowd: { at: { "west-park": 20, "east-park": 20 }, travelling: 100 },
        recordedMoving: 20,
        seed,
        renderTick,
        residentScale: 0.7,
        emit: (at, _g, id, moving) => out.push({ id, x: at[0]!, z: at[2]!, moving }),
      });
      return out;
    };

    const westA = collect([-10, 120, -20, 30], "amsterdam", 10);
    const westB = collect([-10, 120, -20, 30], "amsterdam", 10);
    const westLater = collect([-10, 120, -20, 30], "amsterdam", 15);
    const westOtherSeed = collect([-10, 120, -20, 30], "other-seed", 10);
    const eastOnly = collect([380, 520, -20, 30], "amsterdam", 10);

    assert.deepEqual(westA, westB, "same seed and bounds yield identical coordinates");
    assert.notDeepEqual(westA, westOtherSeed, "different seed changes placement");
    assert.notDeepEqual(
      westA.filter((w) => w.moving).map((w) => [w.x, w.z]),
      westLater.filter((w) => w.moving).map((w) => [w.x, w.z]),
      "moving crowd advances with renderTick",
    );
    assert.ok(westA.length >= 40, "west view places west travellers");
    assert.ok(westA.every((w) => !w.id.startsWith("crowd-at.")), "people staying in parks gather there instead (street-square-life.ts)");
    assert.ok(westA.every((w) => w.x <= 120), "west view places nobody in east");
    assert.ok(eastOnly.length >= 40, "east view places east travellers");
    assert.ok(eastOnly.every((w) => w.x >= 380), "east view places nobody in west");
  });

  it("sends nobody of a square or a path into a building that stands in the square's box", () => {
    const index = buildCrowdWalkIndex([edge(0, 0, 60, 0)], [{ id: "forum", x: 30, y: 0.33, z: 8, halfW: 20, halfD: 10 }]);
    const inTheatre = (x: number, z: number): boolean => (x > 25 && x < 45 && z > 4) || z < -0.1;
    const collect = (wallBlocked?: (x: number, z: number) => boolean) => {
      const out: [number, number][] = [];
      placeVisibleCrowd({
        index, bounds: [-10, 70, -20, 30], crowd: { at: {}, travelling: 200 }, recordedMoving: 0, seed: "pompeii", renderTick: 10,
        residentScale: 0.7, wallBlocked, emit: (at) => out.push([at[0]!, at[2]!]),
      });
      return out;
    };
    const free = collect(), walled = collect(inTheatre);
    assert.ok(free.some(([x, z]) => inTheatre(x, z)), "without walls the box of the square is filled whole");
    assert.equal(walled.length, free.length, "everyone is still drawn");
    assert.deepEqual(walled.filter(([x, z]) => inTheatre(x, z)), [], "nobody stands in the building");
    assert.deepEqual(walled.filter((_, i) => !inTheatre(...free[i]!)), free.filter(([x, z]) => !inTheatre(x, z)), "whoever stood free stays there");
  });

  it("keeps the same walkers on the path when the square's box includes closed or obstructed ground", () => {
    const path = [edge(0, 0, 60, 0)];
    const box = { id: "garden", x: 30, y: 0.33, z: 8, halfW: 20, halfD: 10 };
    const garden = { ...box, ring: [[10, -2], [50, -2], [50, 18], [10, 18], [10, 12.1], [22, 12.1], [22, 2.9], [10, 2.9]],
      closed: (x: number, z: number) => x > 41 && z > 3,
      obstructed: (x: number, z: number) => x > 26 && x < 32 && z > 3 } satisfies CrowdPlaceArea;
    function positions(places: CrowdPlaceArea[]) {
      const points = new Map<string, [number, number]>();
      placeVisibleCrowd({
        index: buildCrowdWalkIndex(path, places), bounds: [-10, 70, -20, 30], crowd: { at: {}, travelling: 200 },
        recordedMoving: 0, seed: "garden", renderTick: 10, residentScale: 0.7,
        emit: (at, _group, id) => points.set(id, [at[0]!, at[2]!]),
      });
      return points;
    }
    const open = positions([box]), mapped = positions([garden]);
    const exclusions = [(x: number, z: number) => x < 22 && z > 2.9 && z < 12.1, garden.closed, garden.obstructed];
    assert.deepEqual([...mapped.keys()], [...open.keys()]);
    for (const excluded of exclusions) assert.ok([...open.values()].some(([x, z]) => excluded(x, z)));
    let inside = 0;
    for (const [id, [x, z]] of open) {
      const point = mapped.get(id)!;
      if (exclusions.some(excluded => excluded(x, z))) assert.ok(Math.abs(point[1]) <= 0.2, id);
      else {
        assert.deepEqual(point, [x, z]);
        if (z > 3) inside++;
      }
    }
    assert.ok(inside > 0);
  });

  it("keeps walkers on already-visible streets stable when panning other streets into view", () => {
    const index = buildCrowdWalkIndex([edge(0, 0, 100, 0), edge(300, 0, 400, 0)], []);
    const capture = (bounds: readonly [number, number, number, number]) => {
      const byId = new Map<string, [number, number]>();
      placeVisibleCrowd({
        index,
        bounds,
        crowd: { at: {}, travelling: 80 },
        recordedMoving: 0,
        seed: "stable",
        renderTick: 7.5,
        residentScale: 0.7,
        emit: (at, _g, id) => byId.set(id, [at[0]!, at[2]!]),
      });
      return byId;
    };
    const narrow = capture([-5, 105, -10, 10]);
    const wide = capture([-5, 405, -10, 10]);
    assert.ok(narrow.size > 20);
    for (const [id, pos] of narrow) {
      assert.deepEqual(wide.get(id), pos, `walker ${id} does not jump when panning`);
    }
  });

  it("shifts walkers toward mapped destinations without adding people", () => {
    const index = buildCrowdWalkIndex([edge(0, 0, 30, 0), edge(300, 0, 330, 0)], [], undefined, undefined, [[10, 0, 0]]);
    let near = 0;
    const total = placeVisibleCrowd({
      index, bounds: [-10, 340, -10, 10], crowd: { at: {}, travelling: 380 }, recordedMoving: 0,
      seed: "busy-station", renderTick: 10, residentScale: 0.7,
      emit: (at) => { if (at[0]! < 100) near++; },
    });
    assert.equal(total, 380);
    assert.equal(near, 280);
  });

  it("places guided tour herds of 10 to 30 behind a flagged guide and families with children", () => {
    const index = buildCrowdWalkIndex(
      [edge(0, 0, 120, 0)],
      [],
      ["coral", "blue", "green", "gold"],
      [
        { kind: "family", weight: 0.4, minSize: 3, maxSize: 5 },
        { kind: "tour", weight: 0.15, minSize: 10, maxSize: 30, guide: true },
      ],
    );
    const emitted: { id: string; groupSize: number; guide: boolean; child: boolean }[] = [];
    placeVisibleCrowd({
      index,
      bounds: [-10, 130, -20, 20],
      crowd: { at: {}, travelling: 180 },
      recordedMoving: 0,
      seed: "tour-herd",
      renderTick: 25,
      residentScale: 0.7,
      emit: (_at, _g, id, _m, groupSize = 1, guide = false, child = false) => {
        emitted.push({ id, groupSize, guide, child });
      },
    });
    const guides = emitted.filter((e) => e.guide);
    const tourMembers = emitted.filter((e) => e.id.startsWith("crowd-tour."));
    assert.ok(guides.length >= 1, "at least one tour guide with flag is emitted");
    assert.ok(tourMembers.length >= 10 && tourMembers.length <= 30 * guides.length, `tour herd sized 10..30 per guide (${tourMembers.length})`);
    assert.ok(emitted.some((e) => e.child && e.groupSize >= 3), "family groups include child figures");
  });

  it("draws a busy scene exactly as it was drawn before the placement stopped allocating per walker", () => {
    // A bent street through a square, a long avenue with tours, crossing streets and group bands.
    const index = buildCrowdWalkIndex(
      [edge(0, 0, 40, 10), edge(40, 10, 90, -5), edge(90, -5, 160, 30), edge(-60, 80, 200, 80), edge(30, -60, 35, 140), edge(120, -70, 110, 150)],
      [{ id: "plaza", x: 60, y: 0.33, z: 2, halfW: 12, halfD: 9 }, { id: "green", x: 100, y: 0.33, z: 80, halfW: 15, halfD: 6 }],
      ["coral", "blue", "green", "gold"],
      [
        { kind: "couple", weight: 0.2, minSize: 2, maxSize: 2 },
        { kind: "family", weight: 0.15, minSize: 3, maxSize: 5 },
        { kind: "tour", weight: 0.1, minSize: 8, maxSize: 20, guide: true },
      ],
    );
    let digest = 2166136261, count = 0;
    const mix = (value: number | string | boolean | undefined): void => {
      const text = typeof value === "number" ? value.toFixed(9) : String(value);
      for (let i = 0; i < text.length; i++) digest = Math.imul(digest ^ text.charCodeAt(i), 16777619);
    };
    for (const [renderTick, travelling, bounds] of [[3, 400, [-80, 220, -80, 160]], [41.5, 900, [20, 140, -20, 90]], [97.25, 2500, [-80, 220, -80, 160]]] as const) {
      placeVisibleCrowd({
        index, bounds, crowd: { at: { plaza: 30 }, travelling }, recordedMoving: 25, seed: "exact", renderTick, residentScale: 0.8,
        walkLinks: [0, 0, 40, 10, 60, 30, -60, 35, 140, 80],
        emit: (at, ...rest) => { count++; for (const value of [...at, ...rest]) mix(value); },
      });
    }
    assert.equal(count, 3337);
    assert.equal(digest >>> 0, 1206358034);
  });

  it("imports neither simulation nor three.js nor DOM modules (structural isolation)", async () => {
    const source = await readFile(new URL("./street-crowd-placement.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/gu)].map((m) => m[1]!);
    for (const specifier of imports) {
      assert.doesNotMatch(specifier, /(simulation|three|view|workbench|app)/u, `must stay pure layout: ${specifier}`);
    }
  });

  it("skips the paths and walkers beside the ground a real eye sees, and keeps every one on its canvas", () => {
    const edges: StreetEdge[] = [];
    for (let k = 0; k <= 400; k += 20) edges.push(edge(k, 0, k, 400), edge(0, k, 400, k));
    const index = buildCrowdWalkIndex(edges, []);
    const camera = eyeCamera([200, 1.6, 380], 0, .12, 60, 1280, 800);
    const run = (view: boolean): Map<string, [number, number]> => {
      const out = new Map<string, [number, number]>();
      placeVisibleCrowd({
        index, bounds: visibleGroundBounds(camera, .33, 12), ...(view && { view: visibleGroundEdges(camera, .33, 12) }),
        crowd: { at: {}, travelling: 6000 }, recordedMoving: 0, seed: "eye", renderTick: 3, residentScale: .7, maxTotal: 1e6,
        emit: (at, _g, id) => out.set(id, [at[0]!, at[2]!]),
      });
      return out;
    };
    const all = run(false), kept = run(true), screen = { x: 0, y: 0, depth: 0 };
    const onCanvas = [...all].filter(([, [x, z]]) => {
      const p = projectEye({ ...camera, perspective: camera.perspective! }, x, .33, z, screen);
      return p.x >= 0 && p.x <= 1280 && p.y >= 0 && p.y <= 800;
    });
    assert.ok(onCanvas.length > 50, onCanvas.length + " walkers on the canvas");
    assert.ok(kept.size < all.size * .75, kept.size + " placed of " + all.size + " in the box round the view");
    for (const [id, at] of onCanvas) assert.deepEqual(kept.get(id), at, id + " is on the canvas");
  });
});

it("a promenade has lingering groups, strollers and joggers without losing anyone on pause or replay", () => {
  const index = buildCrowdWalkIndex([{ ...edge(0, 0, 600, 0), surface: "pavement" }], []);
  function frame(renderTick: number) {
    const people = new Map<string, { stride: number; x: number; moving: boolean }>();
    placeVisibleCrowd({ index, bounds: [-1, 601, -3, 3], crowd: { at: {}, travelling: 160 }, recordedMoving: 0,
      seed: "promenade", renderTick, residentScale: 1,
      emit: (p, _color, id, moving) => people.set(id, { x: p[0]!, stride: p[4]!, moving }) });
    return people;
  }
  const a = frame(8), b = frame(8.1);
  assert.equal(a.size, 160);
  assert.deepEqual(frame(8), a);
  const stayed = [...a].filter(([id, p]) => !p.moving && !b.get(id)!.moving);
  assert.ok(stayed.length > 10);
  for (const [id, p] of stayed) assert.deepEqual(b.get(id), p);
  const steps = [...a].filter(([id, p]) => p.moving && b.get(id)!.moving).map(([id, p]) => b.get(id)!.stride - p.stride);
  assert.ok(Math.max(...steps) > 1.8 * Math.min(...steps));
});
