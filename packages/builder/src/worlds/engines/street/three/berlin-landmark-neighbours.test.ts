import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { roofHeight, type RealRoofsFile } from "../layout/city-map-roof-model.ts";
import { landmarkOwner } from "./city-backdrop-landmarks.ts";
import { skippedBuilding } from "./city-backdrop-buildings.ts";

// Every building of the map that a landmark's own model stands for: its outline, its parts and what the model takes in.
let map: CityMap, file: RealRoofsFile, roofed: CityMap, own: Map<number, MapBuilding>;
beforeAll(async () => {
  map = cityMap("berlin");
  file = await loadCityRoofFaces("berlin");
  roofed = withRealRoofs(map, file);
  own = new Map();
  for (const b of map.buildings) {
    if (landmarkOwner(map, b, b.partOf === undefined ? undefined : map.buildings[b.partOf])) own.set(b.index, b);
    for (const i of mapLandmark(map, b)?.skip?.(map, b) ?? []) own.set(i, map.buildings[i]!);
  }
});

const BESIDE = 2 / CITY_UNIT, STEP = 0.5 / CITY_UNIT;
const within = (p: Point2, rings: readonly (readonly Point2[])[]): boolean => inFootprint(p, rings) ||
  rings.some((ring) => ring.some((a, i) => projectOnSegment(p, a, ring[(i + 1) % ring.length]!).distance < BESIDE));

/** The square metres of a body inside or within 2 m of a landmark's model, how high (m) it stands there and how much
 *  of the whole body stands about as high (5 m less or more). */
function beside(body: MapBuilding): { area: number; high: number; share: number; of: string } {
  const [l, r, n, f] = body.box, found = { area: 0, high: 0, share: 0, of: "" };
  const heights: number[] = [];
  const near = [...own.values()].filter(({ box }) => box[0] < r + BESIDE && box[1] > l - BESIDE && box[2] < f + BESIDE && box[3] > n - BESIDE);
  if (near.length) for (let x = l + STEP / 2; x < r; x += STEP) for (let z = n + STEP / 2; z < f; z += STEP) {
    if (!inFootprint([x, z], body.rings)) continue;
    const high = roofHeight(body.roofModel!, x, z) * CITY_UNIT, mark = near.find(({ rings }) => within([x, z], rings));
    heights.push(high);
    if (!mark) continue;
    found.area += (STEP * CITY_UNIT) ** 2;
    found.high = Math.max(found.high, high);
    found.of ||= mark.name ?? map.buildings[mark.partOf ?? mark.index]!.name ?? `${mark.index}`;
  }
  return { ...found, share: heights.filter((h) => h > found.high - 5).length / Math.max(heights.length, 1) };
}

describe("the surveyed bodies beside Berlin's landmarks with their own model", () => {
  it("covers the cathedral, the museums, the gate, the tower, the Reichstag, the station, the churches and the Pressehaus", () => {
    const names = new Set([...own.values()].map(({ name }) => name));
    for (const name of ["Berliner Dom", "Pergamonmuseum", "Neues Museum", "Altes Museum", "Bode-Museum", "Alte Nationalgalerie", "James-Simon-Galerie",
      "Brandenburger Tor", "Berliner Fernsehturm", "Reichstagsgebäude", "Berlin Hauptbahnhof", "St. Marienkirche", "Neue Synagoge", "Konzerthaus Berlin",
      "Rotes Rathaus", "Pressehaus"]) expect(names, name).toContain(name);
  });

  it("adds no body inside or within 2 m of one", () => {
    const posts = (file.posts?.length ?? 0) / 3, added = roofed.buildings.slice(map.buildings.length, roofed.buildings.length - posts);
    const found = added.map((b) => ({ index: b.index, ...beside(b) })).filter(({ area }) => area > 0);
    expect(found).toEqual([]);
  });

  // A neighbour whose survey stands higher than the map says as a whole is a house of its own (the map gives sheds and
  // passages 5 m). Where only a small part of it rises beside the landmark, that part is the landmark's own body.
  it("lets no part of a neighbour rise beside one as a second body of the landmark", () => {
    const mapped = (b: MapBuilding): number => map.buildings[b.index]!.top * CITY_UNIT + 3;
    const found = map.buildings.filter((b) => !own.has(b.index) && !(b.partOf !== undefined && own.has(b.partOf)))
      .map((b) => roofed.buildings[b.index]!).filter((b) => b.roofModel && !skippedBuilding(b, new Set()))
      .map((b) => ({ index: b.index, mapped: mapped(b), ...beside(b) }))
      .filter(({ area, high, mapped, share }) => area > 0 && high > mapped && share < 1 / 3);
    expect(found).toEqual([]);
  });
});
