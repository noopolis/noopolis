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
