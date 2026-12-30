import { afterEach, describe, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import type { StreetEdge } from "../../../shared/layout/index.ts";
import { BERLIN_RAIL_BRIDGES } from "../layout/berlin-rail-bridges.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { WAY_TUNNEL } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { wayHalfWidth } from "../layout/city-map-way-width.ts";
import { buildCrowdWalkIndex } from "../layout/street-crowd-placement.ts";
import { METRE, ROOM_STRIDE, type WalkRoom } from "../layout/street-crowd-room.ts";
import { underStone } from "../three/berlin-stone-models.ts";
import { crowdRoom } from "./crowd-ground.ts";

// The room of one pavement that runs straight between two points of a city.
function roomOf(from: readonly [number, number], to: readonly [number, number], mapCity = "berlin"): WalkRoom {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const index = buildCrowdWalkIndex([{ from: [from[0], .33, from[1]], to: [to[0], .33, to[1]], length, surface: "sidewalk" } as StreetEdge], []);
  const room = crowdRoom({ mapCity })(index)!;
  room.begin(Infinity);
  return room.of(index.polylines[0]!);
}

describe("the crowd under Berlin's elevated railway", () => {
  it("leads beside a stone pier that stands on the mapped line, and hides who does not fit", () => {
    const [a, b] = BERLIN_RAIL_BRIDGES.find(({ name }) => name.startsWith("Spree"))!.piers![1]!;
    const { nodes, count } = roomOf([-339.8, -99.2], [-356.2, -83.5]);
    let seen = 0;
    for (let i = 0; i < count; i++) {
      const [x, , z, nx, nz, low, high, , , hidden] = nodes.subarray(i * ROOM_STRIDE), o = (low! + high!) / 2;
      if (hidden) continue;
      expect(projectOnSegment([x! + nx! * o, z! + nz! * o], a, b).distance, `node ${i}`).toBeGreaterThan(.95 * METRE);
      seen++;
    }
    expect(seen).toBeGreaterThan(count * .7);
  });

  it("is not seen where a way leads through the brick between two bridges, and is seen under a bridge", () => {
    const seen = (from: [number, number], to: [number, number]): number[] => {
      const { nodes, count } = roomOf(from, to);
      return Array.from({ length: count }, (_, i) => nodes[i * ROOM_STRIDE + 9]!);
    };
    expect(seen([-873, -285], [-867, -262])).toContain(1);
    expect(seen([-278, -88], [-278, -52])).not.toContain(1);
  });
});

describe("the crowd beside a measured landmark", () => {
  afterEach(() => { setRenderLook("current"); });

  it("walks round its porch in the detailed look, where the map only has a smaller house", () => {
    setRenderLook("detailed");
    const { nodes, count } = roomOf([-156.6, 178], [-153.6, 206]);
    for (let i = 0; i < count; i++) {
      const [x, , z, nx, nz, low, high, , , hidden] = nodes.subarray(i * ROOM_STRIDE), o = (low! + high!) / 2;
      if (!hidden) expect(underStone("berlin", [x! + nx! * o, z! + nz! * o]), `node ${i}`).toBe(false);
    }
  });
});

describe("the crowd beside a separated cycleway", () => {
  it("keeps Amsterdam Jodenbreestraat footway walkers off the parallel red cycleway", () => {
    const length = Math.hypot(279.5 - 310, 185 - 206);
    const index = buildCrowdWalkIndex([{ from: [310, .33, 206], to: [279.5, .33, 185], length, surface: "sidewalk" } as StreetEdge], []);
    const room = crowdRoom({ mapCity: "amsterdam" })(index)!;
    room.begin(Infinity);
    const { nodes, count } = room.of(index.polylines[0]!);
    expect(count).toBeGreaterThan(5);
    // The parallel cycleway runs through (294.9, 199.5) with half-width 0.42: no free band may reach onto it.
    let nearest = Infinity;
    for (let i = 0; i < count; i++) {
      const [x, , z, nx, nz, low, high, , , hidden] = nodes.subarray(i * ROOM_STRIDE);
      if (hidden) continue;
      for (const o of [low!, (low! + high!) / 2, high!]) nearest = Math.min(nearest, Math.hypot(x! + nx! * o - 294.9, z! + nz! * o - 199.5));
    }
    expect(nearest).toBeGreaterThan(0.5);
  });

  it("leaves no walker's place on a mapped cycleway that runs beside or over a footway", () => {
    const map = cityMap("amsterdam")!;
    const lanes = map.ways.filter((way) => way.kind === "cycleway" && !(way.flags & WAY_TUNNEL)).flatMap((way) =>
      way.points.slice(1).map((b, i) => [way.points[i]!, b, wayHalfWidth(way)] as const));
    for (const [from, to] of [[[-182.5, 545.3], [-254.6, 489.4]], [[-82.3, 264.8], [-110.3, 229.3]], [[290.4, -277.5], [315.6, -262.4]]] as const) {
      const { nodes, count } = roomOf(from, to, "amsterdam");
      let seen = 0, on = 0;
      for (let i = 0; i < count; i++) {
        const [x, , z, nx, nz, low, high, , , hidden] = nodes.subarray(i * ROOM_STRIDE);
        if (hidden) continue;
        seen++;
        if ([low!, (low! + high!) / 2, high!].some((o) => lanes.some(([a, b, half]) => projectOnSegment([x! + nx! * o, z! + nz! * o], a, b).distance < half))) on++;
      }
      expect(seen, `${from}`).toBeGreaterThan(20);
      expect(on, `${from}`).toBe(0);
    }
  });
});
