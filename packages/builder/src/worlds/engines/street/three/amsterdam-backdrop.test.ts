import { describe, expect, it } from "vitest";
import { amsterdamMap, type AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import { facadeFloats, FacadeStyle, packFacade, unpackFacade } from "../../../shared/three/facade-shader.ts";
import type { Backdrop } from "../../../shared/three/city-mesh.ts";
import { mapBuildingId } from "../layout/amsterdam-map-visit.ts";
import { amsterdamBackdrop, skippedBuilding } from "./amsterdam-backdrop.ts";

const none = new Set<number>();
// The map with only its buildings, so a count measures walls and roofs alone.
const buildingsOnly = (map: AmsterdamMap): AmsterdamMap =>
  ({ ...map, outline: [], water: [], cover: [], ways: [], rails: [], trees: [] });
const vertexCount = ({ flats, facades }: Backdrop): number => flats.length / 6 + facades.length / facadeFloats;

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

const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

describe("amsterdamBackdrop", () => {
  const map = amsterdamMap();
  const full = amsterdamBackdrop(map, none);

  it("is whole triangles of finite floats: six per flat vertex, ten per facade vertex", () => {
    expect(full.flats.length).toBeGreaterThan(0);
    expect(full.facades.length).toBeGreaterThan(0);
    expect(full.flats.length % 18).toBe(0);
    expect(full.facades.length % (3 * facadeFloats)).toBe(0);
    let bad = 0;
    for (const n of full.flats) if (!Number.isFinite(n)) bad++;
    for (const n of full.facades) if (!Number.isFinite(n)) bad++;
    expect(bad).toBe(0);
  });

  it("gives every facade vertex coordinates on its wall and a code that unpacks to a style", () => {
    const styles = new Set<number>();
    let bad = 0, red = 0;
    for (let i = 0; i < full.facades.length; i += facadeFloats) {
      const [along = -1, up = -1, roof = -1, code = -1] = full.facades.subarray(i + 6, i + 10);
      const facade = unpackFacade(code);
      // A blank piece of party wall may rise past its own roof line where the neighbour's roof crosses it.
      const under = facade.style === FacadeStyle.blank || roof >= up - 1e-3;
      if (along < -1e-3 || up < -1e-3 || !under || !Number.isInteger(code) || code >= 2 ** 24) bad++;
      if (packFacade(facade) !== code) bad++;
      styles.add(facade.style);
      if (facade.red) red++;
    }
    expect(bad).toBe(0);
    expect(red).toBeGreaterThan(0);
    for (const style of Object.values(FacadeStyle)) expect(styles.has(style)).toBe(true);
  });

  it("is the same every time", () => {
    const again = amsterdamBackdrop(map, none);
    expect(same(again.flats, full.flats)).toBe(true);
    expect(same(again.facades, full.facades)).toBe(true);
  });

  it("draws windows without adding vertices", () => {
    // Before facades the backdrop held 2,587,113 six-float vertices; windows must not add more than a tenth.
    expect(vertexCount(full)).toBeLessThan(2_587_113 * 1.1);
  });

  it("cuts party walls down to what shows above the neighbour", () => {
    const only = buildingsOnly(map);
    const cut = amsterdamBackdrop(only, none), whole = amsterdamBackdrop(only, none, { keepPartyWalls: true });
    expect(cut.facades.length).toBeLessThan(whole.facades.length);
    expect(wallArea(cut.facades, facadeFloats)).toBeLessThan(wallArea(whole.facades, facadeFloats) * 0.75);
  });

  it("leaves out a skipped building, and an outline's parts with it", () => {
    const only = buildingsOnly(map), count = (m: AmsterdamMap, skip: ReadonlySet<number>): number => vertexCount(amsterdamBackdrop(m, skip));
    const drawn = count(only, none);
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && !skippedBuilding(b, none));
    const outline = map.buildings.find((b) => b.outline && b.parts?.length);
    if (!house || !outline) throw new Error("The map has no plain house or no outline with parts.");
    expect(count({ ...only, buildings: [house] }, none)).toBeGreaterThan(0);
    expect(count({ ...only, buildings: [house] }, new Set([house.index]))).toBe(0);
    expect(count(only, new Set([house.index]))).toBeLessThan(drawn);
    const parts = map.buildings.filter((b) => outline.parts?.includes(b.index));
    expect(count({ ...only, buildings: [outline] }, none)).toBe(0);
    expect(count({ ...only, buildings: parts }, none)).toBeGreaterThan(0);
    expect(count({ ...only, buildings: parts }, new Set([outline.index]))).toBe(0);
  });

  it("knows the vertices each building takes, so an opened one can be left out, and an outline by its parts", () => {
    const only = buildingsOnly(map), size = (spans: readonly (readonly [number, number])[]): number => spans.reduce((sum, [a, b]) => sum + b - a, 0);
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && !skippedBuilding(b, none))!;
    const alone = amsterdamBackdrop({ ...only, buildings: [house] }, none), hole = alone.holeOf?.(mapBuildingId(house.index));
    expect(hole && size(hole.flats) + size(hole.facades)).toBe(vertexCount(alone));
    const outline = map.buildings.find((b) => b.outline && (b.parts?.length ?? 0) > 1)!;
    const parts = amsterdamBackdrop({ ...only, buildings: map.buildings.filter((b) => b === outline || outline.parts?.includes(b.index)) }, none);
    const whole = parts.holeOf?.(mapBuildingId(outline.index));
    expect(whole && size(whole.flats) + size(whole.facades)).toBe(vertexCount(parts));
    expect(full.holeOf?.("oude-kerk")).toBeNull();
  });
});
