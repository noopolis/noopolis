import { describe, expect, it } from "vitest";
import { wallPanels } from "./city-wall-panels-test-support.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { facadeFloats, FacadeStyle, packFacade, unpackFacade } from "../../../shared/three/index.ts";
import type { Backdrop, TileData } from "../../../shared/three/index.ts";
import type { AxisView } from "../../../shared/layout/index.ts";
import { mapBuildingId } from "../layout/city-map-visit.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityBackdrop, skippedBuilding } from "./city-backdrop.ts";

const none = new Set<number>();
const GROUND = 0, BLOCKS = 1, HOUSES = 2;
// The map with only its buildings, so a count measures walls and roofs alone.
const buildingsOnly = (map: CityMap): CityMap =>
  ({ ...map, outline: [], water: [], cover: [], ways: [], rails: [], trees: [] });

interface Built extends TileData { box: readonly number[] }
// Every tile of one level of a backdrop, its index prepared first.
function tilesOf(backdrop: Backdrop, level: number): Built[] {
  const { tiles } = backdrop, { size, box, build } = tiles.levels[level]!, out: Built[] = [];
  while (tiles.prepare && !tiles.prepare());
  for (let row = 0; row < Math.ceil(tiles.depth / size); row++)
    for (let column = 0; column < Math.ceil(tiles.width / size); column++) {
      const at = box(column, row);
      if (at) out.push({ ...build(column, row), box: at });
    }
  return out;
}
const vertexCount = (tiles: readonly TileData[]): number =>
  tiles.reduce((sum, { flats, facades }) => sum + flats.length / 6 + (facades?.length ?? 0) / facadeFloats, 0);

// The area of the upright triangles of an array of `stride` floats per vertex: the walls.
function wallArea(vertices: Float32Array, stride: number): number {
  let sum = 0;
  const at = (v: number, k: number): number => vertices[v * stride + k]!;
  for (let v = 0; v + 2 < vertices.length / stride; v += 3) {
    const ux = at(v + 1, 0) - at(v, 0), uy = at(v + 1, 1) - at(v, 1), uz = at(v + 1, 2) - at(v, 2);
    const vx = at(v + 2, 0) - at(v, 0), vy = at(v + 2, 1) - at(v, 1), vz = at(v + 2, 2) - at(v, 2);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n = Math.hypot(nx, ny, nz);
    if (n > 0 && Math.abs(ny) < 0.01 * n) sum += n / 2;
  }
  return sum;
}
const walls = (tiles: readonly TileData[]): number => tiles.reduce((sum, { facades }) => sum + (facades ? wallArea(facades, facadeFloats) : 0), 0);
const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

describe("cityBackdrop", () => {
  const map = cityMap("amsterdam"), full = cityBackdrop(map, none);
  const ground = tilesOf(full, GROUND), blocks = tilesOf(full, BLOCKS), houses = tilesOf(full, HOUSES);

  it("is whole triangles of finite floats, six per flat vertex and ten per facade vertex, inside each tile's box", () => {
    for (const [level, tiles] of [[GROUND, ground], [BLOCKS, blocks], [HOUSES, houses]] as const) {
      const { floor, ceiling } = full.tiles.levels[level]!;
      expect(tiles.length).toBeGreaterThan(0);
      for (const { flats, facades = new Float32Array(), box: [l = 0, r = 0, n = 0, f = 0] } of tiles) {
        expect(flats.length % 18).toBe(0);
        expect(facades.length % (3 * facadeFloats)).toBe(0);
        for (const [array, stride] of [[flats, 6], [facades, facadeFloats]] as const)
          for (let i = 0; i < array.length; i += stride) {
            const x = array[i]!, y = array[i + 1]!, z = array[i + 2]!;
            if (!(x >= l - 1e-3 && x <= r + 1e-3 && z >= n - 1e-3 && z <= f + 1e-3 && y >= floor - 1e-3 && y <= ceiling + 1e-3))
              throw new Error(`level ${level} draws (${x}, ${y}, ${z}) outside its tile box`);
          }
      }
    }
  });

  it("gives every facade vertex coordinates on its wall and a code that unpacks to a style", () => {
    const styles = new Set<number>();
    let bad = 0, red = 0;
    for (const { facades = new Float32Array() } of houses)
      for (let i = 0; i < facades.length; i += facadeFloats) {
        const [along = -1, up = -1, roof = -1, code = -1] = facades.subarray(i + 6, i + 10);
        const facade = unpackFacade(code);
        if (along < -1e-3 || up < -1e-3 || roof < up - 1e-3 || !Number.isInteger(code) || code >= 2 ** 24) bad++;
        if (packFacade(facade) !== code) bad++;
        styles.add(facade.style);
        if (facade.red) red++;
      }
    expect(bad).toBe(0);
    expect(red).toBeGreaterThan(0);
    // Curtain glazing is a Tokyo office style. Amsterdam's facadeStyle never assigns it.
    const amsterdam = new Set<number>(Object.values(FacadeStyle));
    amsterdam.delete(FacadeStyle.curtain);
    for (const style of amsterdam) expect(styles.has(style)).toBe(true);
    expect(styles.has(FacadeStyle.curtain)).toBe(false);
  });

  it("draws the same tile the same way every time", () => {
    const again = cityBackdrop(map, none), houseAgain = tilesOf(again, HOUSES);
    houses.forEach(({ flats, facades = new Float32Array() }, i) => {
      if (i % 9) return;
      expect(same(houseAgain[i]!.flats, flats)).toBe(true);
      expect(same(houseAgain[i]!.facades ?? new Float32Array(), facades)).toBe(true);
    });
  });

  it("keeps a houseboat's close fittings inside their tile and in the boat's cutaway span", () => {
    const boat = map.buildings.find(b => b.use === "houseboat" && !skippedBuilding(b, none))!;
    const detail = full.tiles.levels[3]!;
    const column = Math.floor((boat.centre[0] - full.tiles.left) / detail.size);
    const row = Math.floor((boat.centre[1] - full.tiles.near) / detail.size);
    const [l, r, n, f] = detail.box(column, row)!;
    const { flats, spans } = detail.build(column, row);
    const [start, end] = spans!.get(boat.index)!;
    expect(end).toBeGreaterThan(start);
    for (let vertex = start; vertex < end; vertex++) {
      const [x, y, z] = flats.subarray(vertex * 6, vertex * 6 + 3);
      if (x! < l || x! > r || z! < n || z! > f || y! < detail.floor || y! > detail.ceiling)
        throw new Error("houseboat fitting outside its tile");
    }
  });

  it("draws windows without adding vertices, and the far blocks with a fraction of the houses' walls and roofs", () => {
    // Before facades the backdrop held 2,587,113 six-float vertices, and windows added under a tenth. Real roofs fitted
    // close to the 3D BAG's faces (each wing, dormer and set-back, and the party walls that follow them) brought it to
    // 4,099,419 with the frame time unchanged. Keeping the steps of large buildings' roofs (a hotel's, an office
    // block's) brought it to 5,354,202, with the Amsterdam lag probe's p95 and long tasks as before on the 4090. Amsterdam's
    // brick quay walls, backyards and trees (b346860b3) added 137,457 and brought it to 5,680,161; hold it within a
    // fiftieth of that.
    expect(vertexCount(ground) + vertexCount(houses)).toBeLessThan(5_680_161 * 1.02);
    const only = buildingsOnly(map), bare = cityBackdrop(only, none);
    expect(vertexCount(tilesOf(bare, BLOCKS))).toBeLessThan(vertexCount(tilesOf(bare, HOUSES)) * 0.5);
  });

  it("hangs houseboats' rails and fenders in the street detail around them, and only their hulls' band in the houses", () => {
    const detail = full.tiles.levels[3]!, boats = map.buildings.filter((b) => b.use === "houseboat" && !b.hidden).slice(0, 40);
    const hull = (flats: Float32Array, [l = 0, r = 0, n = 0, f = 0]: readonly number[]): number => {
      let count = 0;
      for (let i = 0; i < flats.length; i += 6)
        if (flats[i + 1]! < GROUND_Y - 0.2 && flats[i]! >= l - 0.2 && flats[i]! <= r + 0.2 && flats[i + 2]! >= n - 0.2 && flats[i + 2]! <= f + 0.2) count++;
      return count;
    };
    for (const boat of boats) {
      const column = Math.floor((boat.centre[0] - full.tiles.left) / detail.size), row = Math.floor((boat.centre[1] - full.tiles.near) / detail.size);
      const [l = 0, r = 0, n = 0, f = 0] = detail.box(column, row) ?? [];
      const { flats, spans } = detail.build(column, row);
      expect(hull(flats, boat.box)).toBeGreaterThan(boat.rings[0]!.length * 6);
      expect(spans?.has(boat.index)).toBe(true);
      for (let i = 0; i < flats.length; i += 6) {
        expect(flats[i]! >= l - 1e-3 && flats[i]! <= r + 1e-3 && flats[i + 2]! >= n - 1e-3 && flats[i + 2]! <= f + 1e-3).toBe(true);
        expect(flats[i + 1]!).toBeGreaterThanOrEqual(detail.floor - 1e-3);
      }
    }
    // A house tile draws a band of two triangles a side.
    const [boat] = boats, alone = tilesOf(cityBackdrop({ ...buildingsOnly(map), buildings: [boat!] }, none), HOUSES);
    expect(alone.reduce((sum, { flats }) => sum + hull(flats, boat!.box), 0)).toBe(boat!.rings[0]!.length * 6);
  });

  it("cuts party walls down to what shows above the neighbour, across tile edges too", () => {
    const only = buildingsOnly(map);
    const cut = tilesOf(cityBackdrop(only, none), HOUSES), whole = tilesOf(cityBackdrop(only, none, { keepPartyWalls: true }), HOUSES);
    expect(vertexCount(cut)).toBeLessThan(vertexCount(whole));
    expect(walls(cut)).toBeLessThan(walls(whole) * 0.75);
  });

  it("leaves out a skipped building, and an outline's parts with it, at every level", () => {
    const only = buildingsOnly(map);
    const count = (m: CityMap, skip: ReadonlySet<number>, level = HOUSES): number => vertexCount(tilesOf(cityBackdrop(m, skip), level));
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && !skippedBuilding(b, none));
    const outline = map.buildings.find((b) => b.outline && b.parts?.length);
    if (!house || !outline) throw new Error("The map has no plain house or no outline with parts.");
    for (const level of [BLOCKS, HOUSES]) {
      expect(count({ ...only, buildings: [house] }, none, level)).toBeGreaterThan(0);
      expect(count({ ...only, buildings: [house] }, new Set([house.index]), level)).toBe(0);
    }
    const parts = map.buildings.filter((b) => outline.parts?.includes(b.index));
    // Both levels draw an outline's settled parts, never the unsettled outline itself.
    for (const level of [BLOCKS, HOUSES]) {
      expect(count({ ...only, buildings: [outline] }, none, level)).toBe(0);
      expect(count({ ...only, buildings: parts }, none, level)).toBeGreaterThan(0);
      expect(count({ ...only, buildings: [outline, ...parts] }, new Set([outline.index]), level)).toBe(0);
    }
  });

  it("knows the vertices each building takes in its tile, so an opened one can be left out, and an outline by its parts", () => {
    const only = buildingsOnly(map), taken = (backdrop: Backdrop, id: string, level: number): number => {
      const buildings = backdrop.buildingsOf(id);
      let sum = 0;
      for (const { spans } of tilesOf(backdrop, level))
        for (const building of buildings) {
          const [a = 0, b = 0, c = 0, d = 0] = spans?.get(building) ?? [];
          sum += b - a + d - c;
        }
      return sum;
    };
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && !skippedBuilding(b, none))!;
    const alone = cityBackdrop({ ...only, buildings: [house] }, none);
    for (const level of [BLOCKS, HOUSES]) expect(taken(alone, mapBuildingId(house.index), level)).toBe(vertexCount(tilesOf(alone, level)));
    const outline = map.buildings.find((b) => b.outline && (b.parts?.length ?? 0) > 1)!;
    const parts = cityBackdrop({ ...only, buildings: map.buildings.filter((b) => b === outline || outline.parts?.includes(b.index)) }, none);
    for (const level of [BLOCKS, HOUSES]) expect(taken(parts, mapBuildingId(outline.index), level)).toBe(vertexCount(tilesOf(parts, level)));
    expect(full.buildingsOf("oude-kerk")).toEqual([]);
  });

  it("dresses the parts of a mapped building alike, with their spires, and draws no wall twice where they overlap", () => {
    // The Krijtberg (Sint-Franciscus Xaveriuskerk on the Singel): a nave, aisles and towers mapped as overlapping parts.
    const church = map.buildings.find((b) => b.name === "Sint-Franciscus Xaveriuskerk" && b.outline)!;
    const parts = map.buildings.filter((b) => church.parts?.includes(b.index));
    const [tile] = tilesOf(cityBackdrop({ ...buildingsOnly(map), buildings: [church, ...parts] }, none), HOUSES);
    const facades = tile!.facades!, flats = tile!.flats;
    // One wall colour (before shading) and one facade seed for every part.
    const seeds = new Set<number>();
    for (let i = 0; i < facades.length; i += facadeFloats) seeds.add(unpackFacade(facades[i + 9]!).seed);
    expect(seeds.size).toBe(1);
    // The towers end in spires: roof points well over their walls' tops.
    let wallTop = 0, roofTop = 0;
    for (let i = 1; i < facades.length; i += facadeFloats) wallTop = Math.max(wallTop, facades[i]!);
    for (let i = 1; i < flats.length; i += 6) roofTop = Math.max(roofTop, flats[i]!);
    expect(roofTop).toBeGreaterThan(wallTop + 2);
    // No two wall triangles lie in one plane facing one way over the same ground: they would fight for the pixels.
    const quads = wallPanels(facades).filter(({ p, r }) => Math.hypot(r[0] - p[0], r[1] - p[1]) > 0.05)
      .map(({ p, r, lo, hi }) => ({ a: p, b: r, lo: Math.min(...lo), hi: Math.max(...hi) }));
    let fights = 0;
    for (let i = 0; i < quads.length; i++)
      for (let j = i + 1; j < quads.length; j++) {
        const q = quads[i]!, o = quads[j]!, dx = q.b[0]! - q.a[0]!, dz = q.b[1]! - q.a[1]!, length = Math.hypot(dx, dz);
        const ox = o.b[0]! - o.a[0]!, oz = o.b[1]! - o.a[1]!, along = (p: number[]): number => ((p[0]! - q.a[0]!) * dx + (p[1]! - q.a[1]!) * dz) / length;
        const off = (p: number[]): number => Math.abs((p[0]! - q.a[0]!) * dz - (p[1]! - q.a[1]!) * dx) / length;
        if ((dx * ox + dz * oz) / (length * Math.hypot(ox, oz)) < 0.995 || off(o.a) > 0.06 || off(o.b) > 0.06) continue;
        const shared = Math.min(length, Math.max(along(o.a), along(o.b))) - Math.max(0, Math.min(along(o.a), along(o.b)));
        if (shared > 0.05 && Math.min(q.hi, o.hi) - Math.max(q.lo, o.lo) > 0.05) fights++;
      }
    expect(fights).toBe(0);
  });

  it("finds the buildings standing between the camera and an open floor, and not those behind it", () => {
    // A canal house, seen from the south (+z) and above: the camera looks toward -z.
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && b.top > 4 && !skippedBuilding(b, none) &&
      map.buildingsNear(b.centre[0], b.centre[1] + 8).some((o) => o !== b && o.top > 4))!;
    const tilt = 0.6, view: AxisView = {
      right: [1, 0, 0], down: [0, -Math.cos(tilt), Math.sin(tilt)], front: [0, Math.sin(tilt), Math.cos(tilt)], scale: 20,
      ox: 0, oy: 0, w: 800, h: 600,
    };
    tilesOf(full, GROUND);
    const ghosts = full.ghosts!({ ring: house.rings[0]!, floor: 0.3 + house.base }, view, [house.index]);
    expect(ghosts.length).toBeGreaterThan(0);
    expect(ghosts).not.toContain(house.index);
    for (const index of ghosts) {
      const ghost = map.buildings.find((b) => b.index === index)!;
      if (ghost.outline) continue;
      expect(ghost.centre[1]).toBeGreaterThan(house.centre[1]);
    }
    const lines = full.ghostLines!(ghosts);
    expect(lines.length % 12).toBe(0);
    expect(lines.length).toBeGreaterThan(0);
  });
});
