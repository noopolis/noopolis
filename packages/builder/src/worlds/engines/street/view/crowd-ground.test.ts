import { afterEach, describe, expect, it } from "vitest";
import { finishSteps, setRenderLook } from "../../../core/index.ts";
import type { StreetEdge } from "../../../shared/layout/index.ts";
import { BERLIN_RAIL_BRIDGES } from "../layout/berlin-rail-bridges.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { buildCrowdWalkIndex } from "../layout/street-crowd-placement.ts";
import { METRE, ROOM_STRIDE, type WalkRoom } from "../layout/street-crowd-room.ts";
import { underStone } from "../three/berlin-stone-models.ts";
import { crowdRoom, prepareCrowdGround, squareObstacles } from "./crowd-ground.ts";

// The room of one pavement that runs straight between two points of Berlin.
function roomOf(from: readonly [number, number], to: readonly [number, number]): WalkRoom {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const index = buildCrowdWalkIndex([{ from: [from[0], .33, from[1]], to: [to[0], .33, to[1]], length, surface: "sidewalk" } as StreetEdge], []);
  const room = crowdRoom({ mapCity: "berlin" })(index)!;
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

it("shares an unfinished Berlin index with the first square and resumes without replacing it", () => {
  const scene = { mapCity: "berlin" };
  const preparing = prepareCrowdGround(scene, scene.mapCity);
  for (let i = 0; i < 10; i++) expect(preparing.next().done).toBe(false);
  const blocked = squareObstacles(scene)!;
  const points = [[-873, -285], [-278, -88], [-339.8, -99.2], [-156.6, 178]] as const;
  const first = points.map(([x, z]) => blocked(x, z));
  const resumed = preparing.next();
  expect(resumed.done).toBe(true);
  const ready = finishSteps(prepareCrowdGround(scene, scene.mapCity));
  expect(ready).toBe(resumed.value);
  const copy = { ...scene }, other = prepareCrowdGround(copy, scene.mapCity);
  let slices = 0;
  while (!other.next().done) slices++;
  expect(slices).toBeGreaterThan(20);
  const complete = squareObstacles(copy)!;
  expect(points.map(([x, z]) => complete(x, z))).toEqual(first);
});
