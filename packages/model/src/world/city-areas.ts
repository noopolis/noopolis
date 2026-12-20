// A city's areas (areas.geo.json): GeoJSON features in longitude, latitude order, each with an id and a role: the
// baked extent, named districts and neighbourhoods, and landmarks by their mapped names (docs/cities.md).
import { z } from "zod";
import type { CityProjection } from "./cities.ts";

const position = z.tuple([z.number(), z.number()]);
const ring = z.array(position).min(4);
const geometry = z.union([
  z.strictObject({ type: z.literal("Polygon"), coordinates: z.array(ring).min(1) }),
  z.strictObject({ type: z.literal("Point"), coordinates: position }),
]);
export const cityAreaRoles = ["extent", "district", "neighbourhood", "landmark"] as const;
export type CityAreaRole = (typeof cityAreaRoles)[number];

const feature = z.strictObject({
  type: z.literal("Feature"),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  properties: z.strictObject({
    role: z.enum(cityAreaRoles),
    name: z.string().min(1),
    // A neighbourhood's district.
    district: z.string().optional(),
    // Added past the city's core box (the map's `core`): left out of a map that stops at the core.
    late: z.boolean().optional(),
    // Added past the map's `inner` box (the city before its last district): left out of a map that stops at that box.
    outer: z.boolean().optional(),
    // Named district stage (e.g. "esquiline"): active only when the map's `districts` list includes it.
    stage: z.string().optional(),
  }),
  geometry,
});
export const cityAreasSchema = z.strictObject({ type: z.literal("FeatureCollection"), features: z.array(feature) });
export type CityAreas = z.infer<typeof cityAreasSchema>;
export type CityAreaFeature = CityAreas["features"][number];

/** An area in scene units: its outer ring (empty for a point) and its point (a point's place, a polygon's centre). */
export interface CityArea { id: string; role: CityAreaRole; name: string; district?: string; late?: boolean; outer?: boolean; stage?: string; ring: [number, number][]; at: [number, number] }

/** Parses areas.geo.json, read as unknown: ids unique, one extent at most, neighbourhoods in known districts. */
export function parseCityAreas(input: unknown): CityAreas {
  const areas = cityAreasSchema.parse(input), ids = new Set<string>();
  for (const f of areas.features) {
    if (ids.has(f.id)) throw Error("Duplicate area id: " + f.id);
    ids.add(f.id);
    if (f.properties.role !== "landmark" && f.geometry.type !== "Polygon") throw Error(f.id + ": a " + f.properties.role + " is a polygon.");
  }
  if (areas.features.filter((f) => f.properties.role === "extent").length > 1) throw Error("A city has one extent.");
  for (const f of areas.features)
    if (f.properties.role === "neighbourhood" && !areas.features.some((d) => d.id === f.properties.district && d.properties.role === "district"))
      throw Error(f.id + " names no district of the city.");
  return areas;
}

/** The areas projected into scene units. */
export function projectAreas(areas: CityAreas, projection: CityProjection): CityArea[] {
  return areas.features.map((f): CityArea => {
    const { role, name, district, late, outer, stage } = f.properties;
    if (f.geometry.type === "Point") {
      const [lon, lat] = f.geometry.coordinates;
      const at = projection.point([lat, lon]);
      return { id: f.id, role, name, ...(district && { district }), ...(late && { late }), ...(outer && { outer }), ...(stage && { stage }), ring: [], at };
    }
    const shell = f.geometry.coordinates[0] ?? [];
    // GeoJSON closes its rings; the scene's rings do not repeat the first point.
    const ring = shell.slice(0, -1).map(([lon, lat]) => projection.point([lat, lon]));
    return { id: f.id, role, name, ...(district && { district }), ...(late && { late }), ...(outer && { outer }), ...(stage && { stage }), ring, at: polygonCentre(ring) };
  });
}

/** The centre of a polygon's area (its vertex mean when it has none). */
export function polygonCentre(ring: readonly (readonly [number, number])[]): [number, number] {
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!, c = x0 * z1 - x1 * z0;
    a += c;
    x += (x0 + x1) * c;
    z += (z0 + z1) * c;
  }
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(1, ring.length);
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [x / (3 * a), z / (3 * a)];
}

/** Whether a point lies inside a ring (even-odd). */
export function insideRing(p: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
