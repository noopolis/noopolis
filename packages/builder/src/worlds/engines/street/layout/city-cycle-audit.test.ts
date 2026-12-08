import { describe, expect, it } from "vitest";
import { auditCycleRides, cycleSurfaces } from "./city-cycle-audit.ts";
import { buildCycleNetwork } from "./city-cycle-network.ts";
import type { CityMap, MapRail, MapWay } from "./city-map-data.ts";
import { WAY_CYCLE_LANE, WAY_ONEWAY } from "./city-map-format.ts";

const way = (kind: MapWay["kind"], z: number, flags = 0, x0 = -50, x1 = 50): MapWay => ({ kind, flags, layer: 0, points: [[x0, z], [x1, z]] });
const testMap = (ways: MapWay[], rails: MapRail[] = []): CityMap => ({ ways, rails, furniture: [] }) as unknown as CityMap;

// A two-way street at z 0 (half 1.05 with pavements), a road with cycle lanes at z 20 (half 1.92),
// a two-way cycleway at z 40 (half 0.55) with a street beside it at z 36, a footway at z 60 and tram rails at z 80.
const town = testMap(
  [way("street", 0), { ...way("main", 20, WAY_CYCLE_LANE), lanes: 2 }, way("cycleway", 40), way("street", 36), way("footway", 60)],
  [{ kind: "tram", flags: 0, points: [[-50, 80], [50, 80]] }],
);

describe("cycleSurfaces", () => {
  const surface = cycleSurfaces(town), east: [number, number] = [1, 0], north: [number, number] = [0, 1];
  it("tells cycleways and painted lanes from the carriageway", () => {
    expect(surface([0, 40.3], east)).toBe("cycle");
    expect(surface([0, 21.6], east)).toBe("cycle");
    expect(surface([0, 20], east)).toBe("beside");
    expect(surface([0, 0.6], east)).toBe("road");
  });
  it("tells a car lane with a cycle path alongside from one without", () => {
    expect(surface([0, 36], east)).toBe("beside");
    expect(surface([0, 36], north)).toBe("road");
  });
  it("finds riders on a sidewalk or a footway", () => {
    expect(surface([0, 1.4], east)).toBe("pavement");
    expect(surface([0, 60.2], east)).toBe("pavement");
  });
  it("finds riders along tram rails but lets them cross", () => {
    expect(surface([0, 80.3], east)).toBe("track");
    expect(surface([0, 80.3], north)).toBe("other");
  });
});

describe("auditCycleRides", () => {
  it("weights each stretch's samples by its riders, on the side its offset keeps", () => {
    const out = auditCycleRides(town, [
      { a: [-10, 0], b: [10, 0], offset: 0.6, riders: 3 },
      { a: [-10, 0], b: [10, 0], offset: 1.4, riders: 1 },
      { a: [10, 40], b: [-10, 40], offset: 0.3, riders: 2 },
    ]);
    expect(out.road).toBeCloseTo(3);
    expect(out.pavement).toBeCloseTo(1);
    expect(out.cycle).toBeCloseTo(2);
  });
});

describe("buildCycleNetwork", () => {
  // A street square with a cycle-laned side, a cycleway spur, a footway and a street along the tram.
  const square = testMap([
    { kind: "street", flags: 0, layer: 0, points: [[0, 0], [40, 0]] },
    { kind: "main", flags: WAY_CYCLE_LANE, layer: 0, lanes: 2, points: [[40, 0], [40, 40]] },
    { kind: "street", flags: WAY_ONEWAY, layer: 0, points: [[40, 40], [0, 40]] },
    { kind: "cycleway", flags: 0, layer: 0, points: [[0, 40], [0, 0]] },
    { kind: "footway", flags: 0, layer: 0, points: [[0, 0], [40, 40]] },
    { kind: "street", flags: 0, layer: 0, points: [[40, 40], [80, 40]] },
  ], [{ kind: "tram", flags: 0, points: [[40, 40], [80, 40]] }]);

  it("rides cycleways, lanes and streets, never footways or along tram rails", () => {
    const network = buildCycleNetwork(square, "right")!;
    const kinds = new Set(network.links.map((link) => link.kind));
    expect(kinds).toEqual(new Set(["cycleway", "lane", "street"]));
    expect(network.nodes.some(([x]) => x > 40)).toBe(false);
    expect(network.links.some((link) => {
      const a = network.nodes[link.from]!, b = network.nodes[link.to]!;
      return Math.abs(a[0] - a[1]) < 1e-6 && Math.abs(b[0] - b[1]) < 1e-6 && a[0] !== b[0];
    })).toBe(false);
  });
  it("keeps one-way streets one way unless the city lets riders ride against the flow", () => {
    const along = (network: NonNullable<ReturnType<typeof buildCycleNetwork>>): number =>
      network.links.filter((link) => network.nodes[link.from]![1] === 40 && network.nodes[link.to]![1] === 40).length;
    expect(along(buildCycleNetwork(square, "right", false)!)).toBe(1);
    expect(along(buildCycleNetwork(square, "right", true)!)).toBe(2);
  });
  it("keeps riders on the driving side of each way", () => {
    const right = buildCycleNetwork(square, "right", true)!, left = buildCycleNetwork(square, "left", true)!;
    const lane = (network: typeof right) => network.links.find((link) => link.kind === "lane")!.offset;
    expect(lane(right)).toBeGreaterThan(0);
    expect(lane(left)).toBeCloseTo(-lane(right));
  });
});
