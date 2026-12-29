import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { HBF_BUEGEL_OFFSET, HBF_BUEGEL_SPAN, HBF_BUEGEL_THICK, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { withRealRoofs, withRealRoofsInSteps } from "../layout/city-map-real-roofs.ts";
import { roofHeight, roofRange, type RealRoofsFile } from "../layout/city-map-roof-model.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { drawRealRoofInSteps } from "./city-backdrop-real-roofs.ts";
import { shellOf, skippedBuilding } from "./city-backdrop-buildings.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { overLow } from "./city-backdrop-wall-pieces.ts";

let map: CityMap, file: RealRoofsFile, roofed: CityMap, added: MapBuilding[];
beforeAll(async () => {
  map = cityMap("berlin");
  file = await loadCityRoofFaces("berlin");
  roofed = withRealRoofs(map, file);
  added = roofed.buildings.slice(map.buildings.length, roofed.buildings.length - (file.posts?.length ?? 0) / 3);
});
const drawn = (b: MapBuilding): boolean => !skippedBuilding(b, new Set());

/** The metres of a building's outer edge where its roof stands under `metres`, so no wall can rise there. */
function openWall(b: MapBuilding, metres: number): number {
  const ring = b.rings[0]!;
  let open = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!, dx = q[0] - p[0], dz = q[1] - p[1], length = Math.hypot(dx, dz), count = Math.ceil(length / 0.5);
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count, x = p[0] + dx * t, z = p[1] + dz * t, ox = -dz / length * 5e-4, oz = dx / length * 5e-4;
      if (Math.max(roofHeight(b.roofModel!, x + ox, z + oz), roofHeight(b.roofModel!, x - ox, z - oz)) * CITY_UNIT < metres) open += length / count * CITY_UNIT;
    }
  });
  return open;
}

describe("the walls under Berlin's surveyed roofs", () => {
  it("stand at every edge of a house, though the survey is up to a metre smaller than the mapped ground", () => {
    for (const index of [476, 3168, 3753, 5761, 6066, 6155]) expect(openWall(roofed.buildings[index]!, 2), `house ${index}`).toBeLessThan(3);
    // What is left open in the whole city are passages, open ground floors, halls on posts and roofs that stand out over a forecourt.
    const surveyed = roofed.buildings.filter((b) => b.roofModel && !b.base && drawn(b));
    expect(surveyed.length).toBeGreaterThan(5000);
    expect(surveyed.reduce((sum, b) => sum + openWall(b, 1), 0)).toBeLessThan(1900);
  }, 60_000);

  it("stay off the trees and paths that the map has beside a house", () => {
    const tall = (on: CityMap, at: Point2): boolean => on.buildingsNear(...at).some((b) => !b.base && drawn(b) && inFootprint(at, b.rings) &&
      (b.roofModel ? roofHeight(b.roofModel, ...at) : b.top) * CITY_UNIT > 2);
    const walled = (at: Point2): boolean => tall(roofed, at) && !tall(map, at);
    expect(map.trees.filter((t) => walled([t[0], t[1]]))).toEqual([]);
    // The longest stretch of one path in a wall. A path may end at a door, half a step inside the wall's line.
    let longest = 0;
    for (const way of map.ways) if (way.layer >= 0 && !(way.flags & 18)) for (const [i, q] of way.points.slice(1).entries()) {
      const p = way.points[i]!, length = Math.hypot(q[0] - p[0], q[1] - p[1]), count = Math.ceil(length);
      let inside = 0;
      for (let k = 0; k < count; k++) if (walled([p[0] + (q[0] - p[0]) * (k + 0.5) / count, p[1] + (q[1] - p[1]) * (k + 0.5) / count])) inside++;
      if (inside) longest = Math.max(longest, inside / count * length * CITY_UNIT);
    }
    expect(longest).toBeLessThan(6);
  }, 60_000);

  it("have windows high over a low neighbour, and are bare just over a high one", () => {
    // The tower of the Haus des Lehrers over the hall at its foot; a house over a neighbour that is two storeys lower.
    const shell = shellOf(roofed.buildings[5566]!, roofed.buildings[5566]!, "berlin"), top = shell.top - shell.floor;
    expect(overLow(shell, shell.floor + 8 / CITY_UNIT, shell.floor + top)).toBe(true);
    expect(overLow(shell, shell.floor + top - 6 / CITY_UNIT, shell.floor + top)).toBe(false);
    const plain = shellOf(map.buildings[5566]!, map.buildings[5566]!, "berlin");
    expect(overLow(plain, plain.floor, plain.top)).toBe(false);
  });

  it("leave the television tower its slim shaft: the ball above it is no wall down to the ground", () => {
    const [x, z] = map.buildings.find((b) => b.name === "Berliner Fernsehturm")!.centre;
    for (const metres of [9, 13, 16]) for (let i = 0; i < 16; i++) {
      const at: Point2 = [x + metres / CITY_UNIT * Math.cos(i * Math.PI / 8), z + metres / CITY_UNIT * Math.sin(i * Math.PI / 8)];
      for (const b of roofed.buildingsNear(...at)) if (b.roofModel && drawn(b) && inFootprint(at, b.rings))
        expect(roofHeight(b.roofModel, ...at) * CITY_UNIT, `body ${b.index}`).toBeLessThan(40);
    }
  });
});

describe("the roof of the Paul-Löbe-Haus", () => {
  it("stands free over the ground at both ends", () => {
    for (const at of [[-697, -74], [-697, -68], [-624, -72], [-622, -70]] as Point2[]) {
      const over = roofed.buildingsNear(...at).filter((b) => drawn(b) && b.roofModel && inFootprint(at, b.rings) && roofHeight(b.roofModel, ...at) > 0.1);
      expect(over.length).toBe(1);
      expect(over[0]!.base * CITY_UNIT).toBeGreaterThan(20);
    }
  });
});

describe("the surveyed houses", () => {
  it("stand once: no house takes the place of another one", () => {
    const whole = roofed.buildings.filter((b) => b.roofModel && !b.base && drawn(b)), twice: number[] = [];
    for (const b of whole) {
      const [l, r, n, f] = b.box, step = Math.max(0.4, Math.min(r - l, f - n) / 10), same = new Map<number, number>();
      let all = 0;
      for (let x = l + step / 2; x < r; x += step) for (let z = n + step / 2; z < f; z += step) if (inFootprint([x, z], b.rings)) {
        all++;
        const high = roofHeight(b.roofModel!, x, z);
        for (const o of roofed.buildingsNear(x, z)) if (o !== b && o.roofModel && !o.base && drawn(o) && inFootprint([x, z], o.rings) &&
          Math.abs(roofHeight(o.roofModel, x, z) - high) * CITY_UNIT < 0.5) same.set(o.index, (same.get(o.index) ?? 0) + 1);
      }
      if ([...same.values()].some((count) => count > all / 2)) twice.push(b.index);
    }
    expect(twice).toEqual([]);
  }, 60_000);
});

describe("the clinic whose own form stands in the scene", () => {
  it("keeps the main house beside it, which is a building of its own on the map", () => {
    expect(map.buildings[6243]!.name).toBe("Charité Campus-Klinik");
    expect(roofed.buildings[9019]!.hidden).toBeFalsy();
  });
});

describe("the houses the map lacks", () => {
  it("wear the fronts of the houses beside them", () => {
    const factories = added.filter((b) => b.use === "works" && (b.partOf === undefined || map.buildings[b.partOf]!.use !== "works") &&
      map.buildingsNear(...b.centre, 5).some((o) => o.use === "house"));
    expect(factories.map((b) => b.index)).toEqual([]);
  });

  it("leave the main station to its own model, with the chimney beside it", () => {
    const station = map.buildings.find((b) => b.use === "station" && b.name === "Berlin Hauptbahnhof")!, frame = hauptbahnhofFrame(station);
    const half = HBF_BUEGEL_OFFSET + HBF_BUEGEL_THICK / 2 + 20 / CITY_UNIT;
    const inside = added.filter((b) => b.rings[0]!.some(([x, z]) => {
      const [across, along] = frame.fromWorld(x, z);
      return Math.abs(across) < half && Math.abs(along) < HBF_BUEGEL_SPAN / 2;
    }));
    expect(inside.map((b) => b.index)).toEqual([]);
  });

  it("are no ruins once the survey has their roof: the map had a building site there", () => {
    expect(map.buildings.filter((b) => b.use === "ruin").length).toBeGreaterThan(10);
    expect(roofed.buildings.filter((b) => b.use === "ruin" && b.roofModel && drawn(b)).map((b) => b.index)).toEqual([]);
  });

  it("bring no post into a track and no bollard into the palace", () => {
    const posts = roofed.buildings.slice(map.buildings.length + added.length);
    expect(posts.length).toBeGreaterThan(100);
    const inTrack = posts.filter(({ centre }) => map.rails.some((rail) => rail.points.slice(1).some((q, i) => projectOnSegment(centre, rail.points[i]!, q).distance * CITY_UNIT < 1.7)));
    expect(inTrack.map((b) => b.centre)).toEqual([]);
    const palace = map.buildings.find((b) => b.name === "Berliner Schloss")!, inside = (on: CityMap): number =>
      on.furniture.filter((item) => item.kind === "bollard" && inFootprint(item.at, palace.rings)).length;
    expect(inside(map)).toBeGreaterThan(0);
    expect(inside(roofed)).toBe(0);
  });
});

describe("the work of the surveyed roofs", () => {
  it("has each roof's lowest and highest point in the file", () => {
    // A roof read without them, so its range is found from its faces.
    const { ranges, ...bare } = file, found = withRealRoofs(map, bare);
    expect(ranges!.length).toBe((file.buildings.length + file.extra.length) * 2);
    for (const [i, b] of roofed.buildings.entries()) if (b.roofModel && i % 25 === 0) {
      const kept = roofRange(b.roofModel, b.rings), real = roofRange(found.buildings[i]!.roofModel!, b.rings);
      expect(kept[0], `lowest of ${i}`).toBeCloseTo(real[0], 2);
      expect(kept[1], `highest of ${i}`).toBeCloseTo(real[1], 2);
    }
  }, 60_000);

  it("comes in many small steps, also for the largest roof", () => {
    let steps = 0;
    for (const run = withRealRoofsInSteps(map, file); !run.next().done;) steps++;
    expect(steps).toBeGreaterThan(100);
    const big = roofed.buildings.filter((b) => b.roofModel && drawn(b)).sort((a, b) => b.roofModel!.pieces.length - a.roofModel!.pieces.length)[0]!;
    const sink = new BackdropSink(), shell = shellOf(big, big, "berlin");
    let before = 0, most = 0;
    for (const run = drawRealRoofInSteps(sink, big.roofModel!, big.rings, shell.wall, shell.covers!); !run.next().done; before = sink.floats) most = Math.max(most, sink.floats - before);
    // Triangles of three corners with six numbers each.
    expect(most / 18).toBeLessThan(600);
  });

  it("leave gardens, squares and courts open where the survey laid a roof over trees or bare ground", () => {
    // The churchyard of the Parochialkirche, the edge of a sports ground, a square, a planted roundabout and a garden.
    const open: Point2[] = [[434, 73], [428.8, 80.6], [429.5, 60], [434.5, 86.5], [-1069.3, -493.1], [546, -503], [514.2, -558.9], [-1079, -617]];
    for (const [x, z] of open)
      expect(roofed.buildingsNear(x, z).filter((b) => drawn(b) && inFootprint([x, z], b.rings)).map(({ index }) => index), `${x},${z}`).toEqual([]);
  });
});
