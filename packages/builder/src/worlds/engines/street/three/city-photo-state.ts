// Lazy per-city photo-facade manifest cache and synchronous lookup helpers (Detailed look only).
// Leaf module with zero imports from city-backdrop-buildings so detail and house tiles read it without cycles.
import { CITY_UNIT } from "@noopolis/model";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { cityAssetUrl } from "../layout/city-page-files-browser.ts";
import { clearRetryPause, nextRetryAt, nowMs, renderLook } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { PhotoFacadeAtlasSpec, PhotoFacadesManifest } from "../../../shared/three/index.ts";

const PHOTO_FACADE_CITIES = new Set(["amsterdam"]);
const manifests = new Map<string, PhotoFacadesManifest | null>();
const specs = new Map<PhotoFacadesManifest, PhotoFacadeAtlasSpec>();
const restoredByManifest = new Map<PhotoFacadesManifest, ReadonlyMap<number, ReadonlySet<number>>>();
const flatHouses = new WeakMap<ReadonlySet<number>, { house: MapBuilding; beside: MapBuilding["rings"] }>();
const loading = new Map<string, Promise<PhotoFacadesManifest | null>>();
const retryAt = new Map<string, number>();
let manifestGeneration = 0;
// How long the list of the fronts may take, in milliseconds: the city stands as built meanwhile, and after.
const LIST_WAIT = 60_000;

export function hasPhotoFacades(city: string): boolean {
  return PHOTO_FACADE_CITIES.has(city);
}

export function photoFacadeGeneration(): number {
  return manifestGeneration;
}

export function isPhotoFacadeLoading(city: string): boolean {
  return loading.has(city);
}

const isDetailedLookActive = (): boolean => renderLook() === "detailed";

/** Triggers lazy fetch of a city's photo facade manifest (Detailed look only); returns null while still in flight. */
export function ensurePhotoFacadesManifest(city: string): PhotoFacadesManifest | null {
  if (!isDetailedLookActive()) return null;
  if (manifests.has(city)) return manifests.get(city) ?? null;
  if (loading.has(city) || (retryAt.get(city) ?? 0) > nowMs()) return null;
  const url = cityAssetUrl(`cities/${city}/facades/manifest.json`);
  if (!url || typeof fetch !== "function") {
    manifests.set(city, null);
    return null;
  }
  const p = fetch(url, { signal: AbortSignal.timeout(LIST_WAIT) })
    .then(async (r) => {
      if (r.status === 404) { manifests.set(city, null); return null; }
      if (!r.ok) throw Error("HTTP " + r.status);
      const data = await r.json() as PhotoFacadesManifest;
      retryAt.delete(city);
      clearRetryPause("photo-manifest:" + city);
      manifests.set(city, data);
      return data;
    })
    .catch(() => {
      retryAt.set(city, nextRetryAt("photo-manifest:" + city));
      return null;
    })
    .finally(() => {
      loading.delete(city);
      manifestGeneration++;
    });
  loading.set(city, p);
  return null;
}

/** Returns the set of covered front edge indices per restored building in the Detailed look, else null. */
export function photoFacadeRestoredEdges(city: string): ReadonlyMap<number, ReadonlySet<number>> | null {
  if (!hasPhotoFacades(city) || !isDetailedLookActive()) return null;
  const manifest = manifests.get(city);
  if (!manifest) return null;
  let byB = restoredByManifest.get(manifest);
  if (!byB) {
    const map = new Map<number, Set<number>>();
    for (const edge of manifest.edges) {
      let set = map.get(edge.b);
      if (!set) map.set(edge.b, (set = new Set()));
      set.add(edge.e);
    }
    restoredByManifest.set(manifest, (byB = map));
  }
  return byB;
}

/** A tile's houses with the photographed ones last, in the order of the list, where those of one picture stand together: what
 *  is left out of the built walls is one piece then, not one a house. */
export function photoHousesLast(city: string, houses: readonly MapBuilding[]): readonly MapBuilding[] {
  const photos = photoFacadeRestoredEdges(city);
  if (!photos || !houses.some((b) => photos.has(b.index))) return houses;
  const here = new Map(houses.map((b) => [b.index, b]));
  return [...houses.filter((b) => !photos.has(b.index)), ...[...photos.keys()].flatMap((id) => here.get(id) ?? [])];
}

// A mapped front steps in or out at most this far (a stoop, a bay window), and a corner beside it this far, in metres.
const FRONT_STEP = 1.6, CORNER_STEP = 0.4;

/** A restored house with the steps of its front pulled onto one plane, the one most of its photo edges lie in. The photo
 *  is flat, so a step's cheek would stand before its windows. Rings keep their corners, so edge numbers hold; other
 *  houses return as they are. */
export function photoFrontHouse(city: string, building: MapBuilding): MapBuilding {
  return flatHouse(city, building)?.house ?? building;
}

/** The rings a restored house shows its neighbours: as built, or as photographed where that lies further back. A wall
 *  beside it is whole then, whichever of the two draws. */
export function photoHouseRings(city: string, building: MapBuilding): MapBuilding["rings"] {
  return flatHouse(city, building)?.beside ?? building.rings;
}

function flatHouse(city: string, building: MapBuilding): { house: MapBuilding; beside: MapBuilding["rings"] } | undefined {
  const edges = photoFacadeRestoredEdges(city)?.get(building.index), ring = building.rings[0];
  if (!edges || !ring) return undefined;
  const known = flatHouses.get(edges);
  if (known) return known;
  const runs = [...edges].map((i) => {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return { a, b, tx: dx / length, tz: dz / length, length };
  });
  type Run = typeof runs[number];
  const along = (r: Run, p: Point2): number => ((p[0] - r.a[0]) * r.tx + (p[1] - r.a[1]) * r.tz) * CITY_UNIT;
  const off = (r: Run, p: Point2): number => ((p[0] - r.a[0]) * r.tz - (p[1] - r.a[1]) * r.tx) * CITY_UNIT;
  const beside = (r: Run, o: Run): boolean => r.tx * o.tx + r.tz * o.tz > 0.9 && Math.abs(off(r, o.a)) <= FRONT_STEP;
  const share = (r: Run): number => runs.reduce((sum, o) => sum + (beside(r, o) && Math.abs(off(r, o.a)) < CORNER_STEP ? o.length : 0), 0);
  const main = runs.reduce((best, r) => (share(r) > share(best) + 1e-6 || (share(r) > share(best) - 1e-6 && r.length > best.length) ? r : best));
  const front = runs.filter((r) => beside(main, r)), corners = new Set(front.flatMap((r) => [r.a, r.b]));
  const spots = [...corners].map((p) => along(main, p)), from = Math.min(...spots) - 1, to = Math.max(...spots) + 1;
  // The outside lies on one side of every ring edge: a corner before the plane moves back as far as a stoop reaches.
  const out = Math.sign(ring.reduce((sum, p) => sum - off(main, p), 0)) || 1;
  const flat = ring.map((p): Point2 => {
    const d = off(main, p), s = along(main, p);
    if (!corners.has(p) && (s < from || s > to || d * out > FRONT_STEP || d * out < -CORNER_STEP)) return p;
    return [p[0] - main.tz * d / CITY_UNIT, p[1] + main.tx * d / CITY_UNIT];
  });
  // What was a cheek between two photo edges closes on its middle, so the photo runs on without a strip of plain wall.
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length, b = ring[j]!, p = flat[i]!, q = flat[j]!;
    if (edges.has(i) || !corners.has(a) || !corners.has(b) || Math.hypot(q[0] - p[0], q[1] - p[1]) * CITY_UNIT > CORNER_STEP) return;
    flat[i] = flat[j] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
  const inner = building.rings.slice(1), back = ring.map((p, i) => off(main, p) * out > 0 ? flat[i]! : p);
  const pair = { house: { ...building, rings: [flat, ...inner] }, beside: [back, ...inner] };
  flatHouses.set(edges, pair);
  return pair;
}

/** Injects a manifest directly (for unit tests or Node runs). */
export function setPhotoFacadesManifest(city: string, manifest: PhotoFacadesManifest | null): void {
  manifests.set(city, manifest);
  manifestGeneration++;
}

/** Builds the cached atlas URL specification for a city once its manifest is loaded. */
export function photoFacadeSpec(city: string): PhotoFacadeAtlasSpec | undefined {
  if (!hasPhotoFacades(city)) return undefined;
  const manifest = ensurePhotoFacadesManifest(city);
  if (!manifest) return undefined;
  const cached = specs.get(manifest);
  if (cached) return cached;
  const baseUrl = cityAssetUrl(`cities/${city}/facades/`);
  if (!baseUrl) return undefined;
  const spec: PhotoFacadeAtlasSpec = { city, baseUrl, atlases: new Map(manifest.atlases.map((a) => [a.id, a])) };
  specs.set(manifest, spec);
  return spec;
}
