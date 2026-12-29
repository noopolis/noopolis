import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { alexanderplatzTrack, berlinAlexanderplatzLiveInstances, REGIONAL_FRAMES, SBAHN_FRAMES } from "./berlin-alexanderplatz-live.ts";
import { ALEXANDERPLATZ_MODEL } from "./berlin-alexanderplatz-model.ts";

const map = cityMap("berlin"), scenery = passingTrains(map);
const context = (renderTick: number, minute: number) => ({
  cityId: "berlin", map, services: undefined, vehicles: [], scenery, renderTick, tickSeconds: 5, simSecondsOfDay: minute * 60,
});

describe("Alexanderplatz's clocks and screens", () => {
  it("stay out of the Default and Pixel looks", () => {
    for (const look of ["current", "pixel"] as const) assert.deepEqual(berlinAlexanderplatzLiveInstances(context(0, 720), look), []);
  });

  it("hang in the middle of their platforms, a screen for each track and a clock on every frame", () => {
    const items = berlinAlexanderplatzLiveInstances(context(0, 720), "detailed"), frames = SBAHN_FRAMES.length + REGIONAL_FRAMES.length;
    assert.equal(items.filter(({ id }) => id.startsWith("departure-board/")).length, 2 * frames);
    assert.equal(items.filter(({ id }) => id.includes("clock")).length, frames);
    assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
    const platforms = map.cover.filter((cover) => ALEXANDERPLATZ_MODEL.platform(cover)).map(({ rings }) => rings[0]!.map(ALEXANDERPLATZ_MODEL.frame));
    for (const { u, v } of [...SBAHN_FRAMES, ...REGIONAL_FRAMES]) {
      const edges = platforms.map((ring) => ring.flatMap((p, i) => {
        const q = ring[(i + 1) % ring.length]!, t = (u - p[0]) / (q[0] - p[0]);
        return t >= 0 && t <= 1 ? [p[1] + (q[1] - p[1]) * t] : [];
      }));
      assert.ok(edges.some((across) => Math.abs((Math.min(...across) + Math.max(...across)) / 2 - v) < 0.1), `${u}, ${v}`);
    }
  });

  it("show the time that runs, and which regional trains come through on tracks 2 and 1", () => {
    const now = berlinAlexanderplatzLiveInstances(context(0, 720), "detailed"), later = berlinAlexanderplatzLiveInstances(context(24, 722), "detailed");
    now.forEach((item, i) => { if (!/gl[34]/.test(item.id)) assert.notEqual(item.mesh, later[i]!.mesh, `${item.id} stands still`); });
    assert.deepEqual([...new Set(scenery.flatMap((train) => alexanderplatzTrack(train)?.track ?? []))].sort(), ["1", "2"]);
  });
});
