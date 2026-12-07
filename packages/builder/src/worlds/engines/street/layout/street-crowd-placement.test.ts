import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "vitest";
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";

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
        emit: (x, _y, z, _h, _s, _g, id, moving) => out.push({ id, x, z, moving }),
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
        emit: (x, _y, z, _h, _s, _g, id) => byId.set(id, [x, z]),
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
      emit: x => { if (x < 100) near++; },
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
      emit: (_x, _y, _z, _h, _s, _g, id, _m, groupSize = 1, guide = false, child = false) => {
        emitted.push({ id, groupSize, guide, child });
      },
    });
    const guides = emitted.filter((e) => e.guide);
    const tourMembers = emitted.filter((e) => e.id.startsWith("crowd-tour."));
    assert.ok(guides.length >= 1, "at least one tour guide with flag is emitted");
    assert.ok(tourMembers.length >= 10 && tourMembers.length <= 30 * guides.length, `tour herd sized 10..30 per guide (${tourMembers.length})`);
    assert.ok(emitted.some((e) => e.child && e.groupSize >= 3), "family groups include child figures");
  });

  it("imports neither simulation nor three.js nor DOM modules (structural isolation)", async () => {
    const source = await readFile(new URL("./street-crowd-placement.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/gu)].map((m) => m[1]!);
    for (const specifier of imports) {
      assert.doesNotMatch(specifier, /(simulation|three|view|workbench|app)/u, `must stay pure layout: ${specifier}`);
    }
  });
});
