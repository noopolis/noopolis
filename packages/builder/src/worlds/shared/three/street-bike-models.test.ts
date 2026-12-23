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

it.each(["bike-cargo", "bike-omafiets", "bike-road", "bike-vintage"] as const)("draws %s whole", (kind) => {
  expect(trianglesPerPart(amsterdamStreetMesh(kind, "near")!)).toBeGreaterThan(4.5);
});

it.each([["bike-omafiets", "bike-omafiets-red"], ["bike-vintage", "bike-vintage-blue"], ["bike-road", "bike-road-cream"]] as const)("paints %s in another colour as %s", (plain, painted) => {
  const a = amsterdamStreetMesh(plain, "near")!, b = amsterdamStreetMesh(painted, "near")!;
  expect(a.some((v, i) => v !== b[i])).toBe(true);
});
