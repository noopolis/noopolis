import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { pinLook } from "../../../core/index.ts";
import { asMesh, readRoofInk, RoofCover } from "../../../shared/three/index.ts";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import { cropCityMap } from "../layout/city-map-crop.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { packRoofPaint, roofPaint, withRealRoofs, withRealRoofsInSteps } from "../layout/city-map-real-roofs.ts";
import { roofHeight, simplerRoof, type RealRoofsFile } from "../layout/city-map-roof-model.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { heightAt } from "./city-backdrop-roof-line.ts";
import { shellOf, skippedBuilding } from "./city-backdrop-buildings.ts";
import { domeOf, drawDome } from "./city-backdrop-domes.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { chimneysOf } from "./city-roof-chimneys.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { realRoofs, type RoofedScene } from "./street-real-roofs.ts";

const NONE: ReadonlySet<number> = new Set();
let map: CityMap, file: RealRoofsFile, roofed: CityMap;
beforeAll(async () => {
  map = cityMap("berlin");
  file = await loadCityRoofFaces("berlin");
  roofed = withRealRoofs(map, file);
});
const named = (name: string): MapBuilding => map.buildings.find((b) => b.name === name)!;

/** How high the drawn houses stand over a point, in metres; `below` leaves out what starts higher than that (a gate). */
function built(on: CityMap, [x, z]: Point2, below = Infinity): number {
  const over = on.buildingsNear(x, z).filter((b) => !skippedBuilding(b, NONE) && b.base * CITY_UNIT < below && inFootprint([x, z], b.rings));
  return Math.max(0, ...over.map((b) => (heightAt(shellOf(b, b.partOf === undefined ? b : on.buildings[b.partOf]!, "berlin"), x, z) - GROUND_Y) * CITY_UNIT));
}
/** Points along a line of corners, at most `step` apart. */
const alongRing = (ring: readonly Point2[], step: number): Point2[] => ring.flatMap((p, i) => {
  const q = ring[(i + 1) % ring.length]!, count = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
  return Array.from({ length: count }, (_, k): Point2 => [p[0] + (q[0] - p[0]) * k / count, p[1] + (q[1] - p[1]) * k / count]);
});
/** The share of a building's ground that stands at least `metres` high. */
function share(on: CityMap, b: MapBuilding, metres: number): number {
  const [l, r, n, f] = b.box;
  let all = 0, high = 0;
  for (let x = l; x <= r; x += 1.5) for (let z = n; z <= f; z += 1.5) if (inFootprint([x, z], b.rings)) {
    all++;
    if (built(on, [x, z]) >= metres) high++;
  }
  return high / all;
}

describe("Berlin's surveyed roofs", () => {
  it("fills the buildings whose mapped parts cover only a piece of them", () => {
    for (const [name, metres, built] of [["Berliner Schloss", 20, 0.8], ["Zionskirche", 10, 0.8], ["Neubau des Auswärtigen Amtes", 15, 0.8]] as const) {
      expect(share(map, named(name), metres), name + " before").toBeLessThan(0.45);
      expect(share(roofed, named(name), metres), name).toBeGreaterThan(built);
    }
  });

  it("keeps the towers and domes that rise out of the surveyed roofs", () => {
    for (const name of ["Berliner Schloss", "Zionskirche", "Sophienkirche", "Nikolaikirche"]) {
      const parts = named(name).parts!.map((i) => roofed.buildings[i]!).filter((p) => !p.hidden);
      expect(Math.max(...parts.map((p) => p.top)), name).toBeCloseTo(Math.max(...named(name).parts!.map((i) => map.buildings[i]!.top)), 5);
    }
  });

  it("rounds the domes the city model gives as a few flat sides", () => {
    // St. Hedwig, 19 m to every side: level along its rim, and higher towards the middle.
    const [x, z] = [-94.6, 131.1], at = (r: number): number[] => Array.from({ length: 12 }, (_, i) =>
      built(roofed, [x + r * Math.cos(i * Math.PI / 6), z + r * Math.sin(i * Math.PI / 6)]));
    const rim = at(7), high = at(2);
    expect(Math.max(...rim) - Math.min(...rim)).toBeLessThan(1);
    expect(Math.min(...high)).toBeGreaterThan(Math.max(...rim) + 4);
    // The round glass light, 7 m wide, sits on its crown without a gap.
    const light = roofed.buildingsNear(x, z).find((b) => b.base > 0 && !skippedBuilding(b, NONE))!, crown = at(1.8)[0]!;
    expect((light.box[1] - light.box[0]) * CITY_UNIT).toBeCloseTo(7, 0);
    expect(light.base * CITY_UNIT).toBeLessThan(crown);
    expect(light.top * CITY_UNIT).toBeGreaterThan(crown + 1);
  });

  it("builds nothing where the city model has only an outline without a height", () => {
    for (const at of [[39.4, -334.7], [60, -311]] as Point2[]) expect(built(roofed, at)).toBe(0);
  });

  it("keeps the ground free where a path, a track, a tree or a street thing of the map stands in a building's yard or gate", () => {
    const ways = map.ways.filter((w) => w.layer >= 0 && !(w.flags & 18)).flatMap((w) => w.points.slice(1).map((q, i): Point2 =>
      [(q[0] + w.points[i]![0]) / 2, (q[1] + w.points[i]![1]) / 2]));
    const spots: Point2[] = [...map.trees.map((t): Point2 => [t[0], t[1]]), ...map.furniture.map((f) => f.at), ...ways];
    const grown = spots.filter((at) => built(map, at) < 1 && built(roofed, at, 3) >= 1);
    // A path may end at a door, half a step inside the wall's line.
    expect(grown.length / spots.length).toBeLessThan(0.0005);
  });

  it("stands over a path through a house as a gate that belongs to the house", () => {
    const gates = roofed.buildings.slice(map.buildings.length).filter((b) => b.partOf !== undefined && b.base > 0);
    expect(gates.length).toBeGreaterThan(20);
    for (const gate of gates) {
      expect(gate.base * CITY_UNIT).toBeGreaterThan(3);
      expect(gate.top).toBeGreaterThan(gate.base);
      expect(roofed.buildings[gate.partOf!]!.parts).toContain(gate.index);
    }
  });

  it("lets no building part hang in the air", () => {
    const outer = (b: MapBuilding): MapBuilding => b.partOf === undefined ? b : roofed.buildings[b.partOf]!, own = (b: MapBuilding): boolean => !!mapLandmark(map, outer(b));
    const topAt = (b: MapBuilding, x: number, z: number): number => own(b) ? b.top : heightAt(shellOf(b, outer(b), "berlin"), x, z) - GROUND_Y;
    let hanging = roofed.buildings.filter((b) => b.base * CITY_UNIT > 1 && !own(b) && !skippedBuilding(b, NONE) && (b.rings[0]?.length ?? 0) > 2);
    // Something that stands reaches up to a part: a storey or a post below, a house at its side, or a viaduct it covers.
    const held = (b: MapBuilding): boolean => {
      const [l, r, n, f] = b.box, within = ([x, z]: Point2): boolean => x > l && x < r && z > n && z < f && inFootprint([x, z], b.rings);
      const near = roofed.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2 + 0.3)
        .filter((o) => o !== b && (own(o) || !skippedBuilding(o, NONE)) && o.base <= b.base && !hanging.includes(o));
      const reaches = (o: MapBuilding, [x, z]: Point2): boolean => inFootprint([x, z], o.rings) && topAt(o, x, z) > b.base - 1 / CITY_UNIT;
      const beside = alongRing(b.rings[0]!, 0.5).flatMap(([x, z]) => [[x + 0.25, z], [x - 0.25, z], [x, z + 0.25], [x, z - 0.25]] as Point2[]);
      return near.some((o) => (within(o.centre) && reaches(o, o.centre)) || beside.some((at) => reaches(o, at))) ||
        map.rails.some((rail) => alongRing(rail.points, 1).some(within));
    };
    for (let before = -1; before !== hanging.length;) {
      before = hanging.length;
      hanging = hanging.filter((b) => !held(b));
    }
    expect(hanging.map((b) => b.index)).toEqual([]);
  });

  it("stands chimneys on the pitched roofs of older houses, inside their walls and apart", () => {
    const houses = roofed.buildings.filter((b) => b.cover && b.roofModel && !b.hidden).slice(0, 1500);
    const stacks = houses.map((b) => ({ b, at: chimneysOf(b, b.roofModel!) })).filter(({ at }) => at.length);
    expect(stacks.length).toBeGreaterThan(150);
    for (const { b, at } of stacks) for (const [i, one] of at.entries()) {
      expect(inFootprint(one.at, b.rings)).toBe(true);
      expect(roofHeight(b.roofModel!, ...one.at)).toBeGreaterThan(1);
      for (const other of at.slice(i + 1)) expect(Math.hypot(one.at[0] - other.at[0], one.at[1] - other.at[1])).toBeGreaterThan(3);
    }
  });

  it("lays Sophienkirche and Nikolaikirche in red tiles", () => {
    for (const name of ["Sophienkirche", "Nikolaikirche"]) {
      const church = roofed.buildings[named(name).index]!, naves = church.outline ? church.parts!.map((i) => roofed.buildings[i]!) : [church];
      const red = naves.map((b) => b.cover!).find(({ cover }) => cover === RoofCover.pantile);
      expect(red && red.color[0], name).toBeGreaterThan((red?.color[2] ?? 1) * 1.25);
    }
  });

  it("uses the same surveyed wall, roof paint and surviving planes for distant blocks", t => {
    pinLook("detailed");
    t.onTestFinished(() => pinLook(null));
    let count = 0, walls = 0;
    for (const b of roofed.buildings) {
      if (b.hidden || !b.roofModel || !b.cover || b.partOf !== undefined) continue;
      const shell = shellOf(b, b, "berlin");
      if (b.paint) {
        expect(shell.wall).toEqual(b.paint);
        walls++;
      }
      expect(shell.roof).toEqual(b.cover.color);
      const far = simplerRoof(b.roofModel, b.rings, .5, .2);
      for (const piece of far.pieces) {
        if (piece.paint) expect(b.roofModel.pieces).toContain(piece);
      }
      count++;
    }
    expect(count).toBeGreaterThan(500);
    expect(walls).toBeGreaterThan(100);
  });

  it("keeps a house at its height from afar, where its small faces drop out", () => {
    const at = (b: MapBuilding, height: (x: number, z: number) => number): number => {
      const all: number[] = [], [l, r, n, f] = b.box;
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const x = l + (r - l) * i / 12, z = n + (f - n) * j / 12;
        if (inFootprint([x, z], b.rings)) all.push(height(x, z));
      }
      return all.sort((a, c) => a - c)[all.length >> 1]!;
    };
    let wrong = 0, seen = 0;
    for (const b of roofed.buildings) if (b.roofModel && !b.hidden && b.index % 9 === 0) {
      const near = b.roofModel, far = simplerRoof(near, b.rings, 0.5, 0.2);
      seen++;
      if (Math.abs(at(b, (x, z) => roofHeight(near, x, z)) - at(b, (x, z) => roofHeight(far, x, z))) * CITY_UNIT > 2) wrong++;
    }
    expect(seen).toBeGreaterThan(500);
    // Without the surveyed rule one house in four sinks to its lowest face; a few with two equal heights still pick the other.
    expect(wrong / seen).toBeLessThan(0.04);
  });

  it("leaves the city's own map as it is", () => {
    const palace = named("Berliner Schloss");
    expect(palace.outline).toBe(true);
    expect(map.buildings.some((b) => b.roofModel ?? b.cover)).toBe(false);
    expect(roofed.buildings[palace.index]!.outline).toBeUndefined();
    expect(roofed.buildings.length).toBe(map.buildings.length + file.extra.length + (file.posts?.length ?? 0) / 3);
    roofed.buildings.forEach((b, i) => expect(b.index).toBe(i));
  });

  it("puts each roof on its own building in a cropped map", () => {
    const palace = named("Berliner Schloss"), [l, r, n, f] = palace.box;
    const crop = cropCityMap(map, [[l - 30, n - 30], [r + 30, n - 30], [r + 30, f + 30], [l - 30, f + 30]]), small = withRealRoofs(crop, file);
    expect(small.buildings.find((b) => b.name === palace.name)!.roofModel).toEqual(roofed.buildings[palace.index]!.roofModel);
    expect(small.buildings.length).toBeLessThan(400);
  });

  it("packs a cover and its colour into one number", () => {
    const packed = packRoofPaint(RoofCover.zinc, [1, 0.5, 0]), paint = roofPaint(packed);
    expect(paint.cover).toBe(RoofCover.zinc);
    paint.color.forEach((v, i) => expect(v).toBeCloseTo([1, 0.5, 0][i]!, 1));
  });
});

describe("a round dome", () => {
  it("rises from its footprint to its crown in facets under ten degrees", () => {
    const ring: Point2[] = [[-4, -4], [4, -4], [4, 4], [-4, 4]], sink = new BackdropSink();
    drawDome(sink, domeOf(ring, 20, 0), { color: [0.4, 0.6, 0.5], cover: RoofCover.zinc });
    const v = sink.result();
    let top = 0;
    for (let i = 0; i < v.length; i += 6) {
      expect(Math.max(Math.abs(v[i]!), Math.abs(v[i + 2]!))).toBeLessThanOrEqual(4.001);
      expect(readRoofInk([v[i + 3]!, v[i + 4]!, v[i + 5]!])[1]?.cover).toBe(RoofCover.zinc);
      top = Math.max(top, v[i + 1]!);
    }
    expect(top).toBeCloseTo(20, 4);
    expect(v.length / 18).toBeGreaterThan(36 * 10);
  });
});

describe("the round domes of Berlin", () => {
  it("stand on the walls under them", () => {
    const domed = roofed.buildings.flatMap((b) => {
      if (b.hidden || skippedBuilding(b, NONE)) return [];
      const shell = shellOf(b, b.partOf === undefined ? b : roofed.buildings[b.partOf]!, "berlin");
      return shell.dome ? [{ shell, dome: shell.dome, at: b.rings[0]![0]! }] : [];
    });
    expect(domed.length).toBeGreaterThan(3);
    for (const { shell, dome, at } of domed) expect(heightAt(shell, ...at), String(shell.building.index)).toBeCloseTo(dome.eave, 6);
  });
});

describe("the looks", () => {
  const scene = (): RoofedScene => {
    const mesh = asMesh(citySolids());
    mesh.backdrop = cityBackdrop(map, NONE);
    return { mesh, *roofed(faces) { return cityBackdrop(yield* withRealRoofsInSteps(map, faces), NONE); } };
  };

  it("loads and draws the surveyed roofs in the Detailed look only, and lets them go with it", async () => {
    const roofs = realRoofs("berlin"), city = scene(), plain = city.mesh.backdrop;
    try {
      for (const look of ["current", "pixel"] as const) {
        pinLook(look);
        expect(roofs.load()).toBeUndefined();
        expect(await roofs.dress(city)).toBe(false);
        expect(city.mesh.backdrop).toBe(plain);
      }
      pinLook("detailed");
      expect(await roofs.dress(city)).toBe(true);
      expect(city.mesh.backdrop).not.toBe(plain);
      expect(await roofs.dress(city)).toBe(false);
      pinLook("current");
      expect(await roofs.dress(city)).toBe(true);
      expect(city.mesh.backdrop).toBe(plain);
      pinLook("detailed");
      expect(realRoofs("amsterdam").load()).toBeUndefined();
    } finally {
      pinLook(null);
    }
  });
});
