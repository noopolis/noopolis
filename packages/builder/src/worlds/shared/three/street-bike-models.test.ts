// A bicycle seen from two metres hangs together: its frame, box and tyres are surfaces, not loose shards.
import { beforeAll, expect, it } from "vitest";
import { amsterdamStreetMesh, preloadAmsterdamStreetAssets } from "./amsterdam-street-assets.ts";
import { pinLook } from "../../core/index.ts";

const STRIDE = 6;

/** Triangles per part that hangs together, with corners closer than a millimetre welded. */
function trianglesPerPart(vertices: Float32Array): number {
  const places = new Map<string, number>(), up: number[] = [], roots = new Set<number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  const corner = (i: number): number => {
    const key = [0, 1, 2].map((k) => Math.round(vertices[i * STRIDE + k]! * 1000)).join();
    let at = places.get(key);
    if (at === undefined) { places.set(key, at = up.length); up.push(at); }
    return at;
  };
  const corners = Array.from({ length: vertices.length / STRIDE }, (_, i) => corner(i));
  for (let i = 0; i < corners.length; i += 3) { up[root(corners[i]!)] = root(corners[i + 1]!); up[root(corners[i + 1]!)] = root(corners[i + 2]!); }
  for (const i of corners) roots.add(root(i));
  return corners.length / 3 / roots.size;
}

beforeAll(async () => {
  pinLook("detailed");
  await preloadAmsterdamStreetAssets();
  return () => pinLook(null);
});

it.each(["bike-cargo", "bike-omafiets", "bike-road", "bike-vintage"] as const)("draws %s whole with clearcoat frame, chrome spokes/rims and matte rubber/rust", (kind) => {
  const near = amsterdamStreetMesh(kind, "near")!;
  const far = amsterdamStreetMesh(kind, "far")!;
  expect(trianglesPerPart(near)).toBeGreaterThan(4.5);
  expect(near.length).toBeGreaterThan(far.length);
  let matte = 0, clearcoat = 0, chrome = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < near.length; i += STRIDE) {
    const y = near[i + 1]!, b = near[i + 5]!;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (b < -6.5) chrome++;
    else if (b < -4) clearcoat++;
    else if (b >= 0) matte++;
  }
  expect(matte).toBeGreaterThan(100);
  expect(clearcoat).toBeGreaterThan(100);
  expect(chrome).toBeGreaterThan(100);
  expect(minY).toBeGreaterThanOrEqual(-0.01);
  expect(minY).toBeLessThanOrEqual(0.02);
  expect(maxY).toBeGreaterThan(0.95);
});

it.each([["bike-omafiets", "bike-omafiets-red"], ["bike-vintage", "bike-vintage-blue"], ["bike-road", "bike-road-cream"]] as const)("paints %s in another colour as %s", (plain, painted) => {
  const a = amsterdamStreetMesh(plain, "near")!, b = amsterdamStreetMesh(painted, "near")!;
  expect(a.some((v, i) => v !== b[i])).toBe(true);
});

it("gives parked city bikes 37-40 mm black tyres, narrow grey rims, fine spokes and stays within saved triangle counts", () => {
  const kinds = ["bike-cargo", "bike-omafiets", "bike-road", "bike-vintage"] as const;
  let nearTris = 0, midTris = 0, farTris = 0;
  for (const kind of kinds) {
    nearTris += amsterdamStreetMesh(kind, "near")!.length / 18;
    midTris += amsterdamStreetMesh(kind, "mid")!.length / 18;
    farTris += amsterdamStreetMesh(kind, "far")!.length / 18;
  }
  expect(nearTris).toBeLessThanOrEqual(8432);
  expect(midTris).toBeLessThanOrEqual(5164);
  expect(farTris).toBeLessThanOrEqual(2840);
  // Inspect front wheel of bike-omafiets (centre x=-0.56, y=0.32, z=0.015, R=0.32).
  const near = amsterdamStreetMesh("bike-omafiets", "near")!;
  const far = amsterdamStreetMesh("bike-omafiets", "far")!;
  let minTyreZ = Infinity, maxTyreZ = -Infinity, brightWheelVerts = 0, spokeTrisNear = 0, spokeTrisFar = 0;
  for (let i = 0; i < near.length; i += STRIDE) {
    const x = near[i]!, y = near[i + 1]!, z = near[i + 2]!, r = near[i + 3]!, b = near[i + 5]!;
    const rad = Math.hypot(x + 0.56, y - 0.32);
    if (rad > 0.28 && rad < 0.325 && Math.abs(z - 0.015) < 0.025 && b >= 0 && r < 0.14) {
      if (z < minTyreZ) minTyreZ = z;
      if (z > maxTyreZ) maxTyreZ = z;
    }
    if (rad > 0.05 && rad < 0.282 && Math.abs(z - 0.015) < 0.025 && b < -6.5) brightWheelVerts++;
  }
  for (let t = 0; t < near.length; t += 18) {
    const cx = (near[t]! + near[t + 6]! + near[t + 12]!) / 3, cy = (near[t + 1]! + near[t + 7]! + near[t + 13]!) / 3;
    const rad = Math.hypot(cx + 0.56, cy - 0.32);
    if (rad > 0.05 && rad < 0.255 && near[t + 5]! >= 0 && near[t + 3]! > 0.2 && near[t + 3]! < 0.35) spokeTrisNear++;
  }
  for (let t = 0; t < far.length; t += 18) {
    const cx = (far[t]! + far[t + 6]! + far[t + 12]!) / 3, cy = (far[t + 1]! + far[t + 7]! + far[t + 13]!) / 3;
    const rad = Math.hypot(cx + 0.56, cy - 0.32);
    if (rad > 0.05 && rad < 0.255 && far[t + 5]! >= 0 && far[t + 3]! > 0.2 && far[t + 3]! < 0.35) spokeTrisFar++;
  }
  expect((maxTyreZ - minTyreZ) * 1000).toBeGreaterThanOrEqual(36.5);
  expect((maxTyreZ - minTyreZ) * 1000).toBeLessThanOrEqual(41.5);
  expect(brightWheelVerts).toBe(0);
  expect(spokeTrisNear).toBeGreaterThanOrEqual(36);
  expect(spokeTrisFar).toBe(0);
});

it("gives bike-cargo a dark top box rail and a dark two-leg front stand", () => {
  const cargo = amsterdamStreetMesh("bike-cargo", "near")!;
  let darkRail = 0, leftFoot = 0, rightFoot = 0, redStand = 0;
  for (let i = 0; i < cargo.length; i += STRIDE) {
    const x = cargo[i]!, y = cargo[i + 1]!, z = cargo[i + 2]!, r = cargo[i + 3]!, b = cargo[i + 5]!;
    if (x > -0.27 && x < 0.73 && y > 0.835 && y < 0.865 && Math.abs(z) > 0.23 && r < 0.16 && b >= 0 && b < 0.16) darkRail++;
    if (x > -0.05 && x < 0.20 && y < 0.04) {
      if (r > 0.32) redStand++;
      if (z < -0.18 && r < 0.16) leftFoot++;
      if (z > 0.18 && r < 0.16) rightFoot++;
    }
  }
  expect(darkRail).toBeGreaterThan(20);
  expect(leftFoot).toBeGreaterThan(5);
  expect(rightFoot).toBeGreaterThan(5);
  expect(redStand).toBe(0);
});
