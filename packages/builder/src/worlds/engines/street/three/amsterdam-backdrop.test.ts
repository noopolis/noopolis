import { describe, expect, it } from "vitest";
import { amsterdamMap, type AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import { amsterdamBackdrop, skippedBuilding } from "./amsterdam-backdrop.ts";

const none = new Set<number>();
// The map with only its buildings, so a count measures walls and roofs alone.
const buildingsOnly = (map: AmsterdamMap): AmsterdamMap =>
  ({ ...map, outline: [], water: [], cover: [], ways: [], rails: [], trees: [] });

// The area of the upright triangles: the walls.
function wallArea(vertices: Float32Array): number {
  let sum = 0;
  for (let i = 0; i + 17 < vertices.length; i += 18) {
    const [ax, ay, az] = [vertices[i]!, vertices[i + 1]!, vertices[i + 2]!];
    const ux = vertices[i + 6]! - ax, uy = vertices[i + 7]! - ay, uz = vertices[i + 8]! - az;
    const vx = vertices[i + 12]! - ax, vy = vertices[i + 13]! - ay, vz = vertices[i + 14]! - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n = Math.hypot(nx, ny, nz);
    if (n > 0 && Math.abs(ny) < 0.01 * n) sum += n / 2;
  }
  return sum;
}

describe("amsterdamBackdrop", () => {
  const map = amsterdamMap();
  const full = amsterdamBackdrop(map, none);

  it("is whole triangles of six finite floats per vertex", () => {
    expect(full.length).toBeGreaterThan(0);
    expect(full.length % 18).toBe(0);
    let bad = 0;
    for (const n of full) if (!Number.isFinite(n)) bad++;
    expect(bad).toBe(0);
  });

  it("is the same every time", () => {
    const again = amsterdamBackdrop(map, none);
    let differ = again.length === full.length ? 0 : 1;
    for (let i = 0; i < full.length && !differ; i++) if (again[i] !== full[i]) differ++;
    expect(differ).toBe(0);
  });

  it("cuts party walls down to what shows above the neighbour", () => {
    const only = buildingsOnly(map);
    const cut = amsterdamBackdrop(only, none), whole = amsterdamBackdrop(only, none, { keepPartyWalls: true });
    expect(cut.length).toBeLessThan(whole.length);
    expect(wallArea(cut)).toBeLessThan(wallArea(whole) * 0.75);
  });

  it("leaves out a skipped building, and an outline's parts with it", () => {
    const only = buildingsOnly(map), drawn = amsterdamBackdrop(only, none).length;
    const house = map.buildings.find((b) => b.use === "house" && b.rings.length === 1 && !skippedBuilding(b, none));
    const outline = map.buildings.find((b) => b.outline && b.parts?.length);
    if (!house || !outline) throw new Error("The map has no plain house or no outline with parts.");
    const alone = amsterdamBackdrop({ ...only, buildings: [house] }, none).length;
    expect(alone).toBeGreaterThan(0);
    expect(amsterdamBackdrop({ ...only, buildings: [house] }, new Set([house.index])).length).toBe(0);
    expect(amsterdamBackdrop(only, new Set([house.index])).length).toBeLessThan(drawn);
    const parts = map.buildings.filter((b) => outline.parts?.includes(b.index));
    expect(amsterdamBackdrop({ ...only, buildings: [outline] }, none).length).toBe(0);
    expect(amsterdamBackdrop({ ...only, buildings: parts }, none).length).toBeGreaterThan(0);
    expect(amsterdamBackdrop({ ...only, buildings: parts }, new Set([outline.index])).length).toBe(0);
  });
});
