// Fetches real open Amsterdam city data for houseboat berths (BAG ligplaatsen) and street parking/furniture
// (PDOK BGT parkeervlak, paal/lichtmast, straatmeubilair). Caches in .local/street/<city>/ (gitignored).
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import type { CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { rdToWgs84 } from "./city-roofs-bag.ts";

function wgsToRd(lat: number, lon: number): [number, number] {
  let x = 121000, y = 487000;
  for (let i = 0; i < 7; i++) {
    const [la, lo] = rdToWgs84(x, y);
    const [laX, loX] = rdToWgs84(x + 1, y);
    const [laY, loY] = rdToWgs84(x, y + 1);
    const dLa = lat - la, dLo = lon - lo;
    const det = (laX - la) * (loY - lo) - (laY - la) * (loX - lo);
    x += (dLa * (loY - lo) - dLo * (laY - la)) / det;
    y += ((laX - la) * dLo - (loX - lo) * dLa) / det;
  }
  return [x, y];
}

export interface GeoFeature {
  readonly id?: string;
  readonly properties?: Readonly<Record<string, unknown>>;
  readonly geometry?: { readonly type: string; readonly coordinates: unknown };
}

export interface StreetRawData {
  readonly ligplaatsen: readonly GeoFeature[];
  readonly parkeervlak: readonly GeoFeature[];
  readonly palen: readonly GeoFeature[];
  readonly meubilair: readonly GeoFeature[];
  readonly roadsAsphalt?: readonly GeoFeature[];
  readonly roadsBrick?: readonly GeoFeature[];
  readonly roadsTiles?: readonly GeoFeature[];
  readonly roadsOpen?: readonly GeoFeature[];
}

export async function fetchJson(url: string, accept = "application/geo+json"): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: accept },
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) return await res.json();
      if (res.status >= 500 || res.status === 429) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Fetches ALL active Amsterdam BAG ligplaatsen (houseboat berths) inside the map bounds. */
async function fetchBagLigplaatsen(lonMin: number, latMin: number, lonMax: number, latMax: number): Promise<GeoFeature[]> {
  const out: GeoFeature[] = [];
  let nextUrl: string | null = "https://api.data.amsterdam.nl/v1/bag/ligplaatsen/?_format=geojson&page_size=1000";
  for (let page = 0; page < 12 && nextUrl; page++) {
    const json = (await fetchJson(nextUrl, "application/geo+json")) as {
      features?: GeoFeature[];
      _links?: { next?: { href?: string | null } };
      links?: { rel?: string; href?: string }[];
    };
    const feats = json.features ?? [];
    for (const f of feats) {
      const p = f.properties ?? {};
      if (p["eindGeldigheid"]) continue;
      if (p["statusOmschrijving"] && p["statusOmschrijving"] !== "Plaats aangewezen") continue;
      const g = f.geometry;
      if (!g || g.type !== "Polygon") continue;
      const ring = (g.coordinates as number[][][])[0];
      if (!ring?.length) continue;
      const [lon, lat] = ring[0]!;
      if (lon! < lonMin || lon! > lonMax || lat! < latMin || lat! > latMax) continue;
      out.push(f);
    }
    const next = json._links?.next?.href ?? json.links?.find((l) => l.rel === "next")?.href ?? null;
    nextUrl = next && feats.length > 0 ? next : null;
  }
  return out;
}

/** Fetches a PDOK BGT collection across a grid of RD tiles covering the target bbox. */
async function fetchBgtTiles(
  collection: string,
  rdBox: readonly [number, number, number, number],
  tileM: number,
  keep: (f: GeoFeature) => boolean,
  extraQuery = "",
): Promise<GeoFeature[]> {
  const [west, south, east, north] = rdBox;
  const tiles: string[] = [];
  for (let y = south; y < north; y += tileM) {
    for (let x = west; x < east; x += tileM) {
      const [latS, lonW] = rdToWgs84(x, y);
      const [latN, lonE] = rdToWgs84(Math.min(east, x + tileM), Math.min(north, y + tileM));
      tiles.push(`${lonW.toFixed(6)},${latS.toFixed(6)},${lonE.toFixed(6)},${latN.toFixed(6)}`);
    }
  }
  const seen = new Set<string>();
  const out: GeoFeature[] = [];
  // Fetch tiles with 6 parallel workers and progress logging so PDOK finishes in ~15s
  let cursor = 0, done = 0;
  const worker = async (): Promise<void> => {
    while (cursor < tiles.length) {
      const bbox = tiles[cursor++]!;
      let nextUrl: string | null = `https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/${collection}/items?bbox=${bbox}${extraQuery}&limit=1000&f=json`;
      for (let page = 0; page < 6 && nextUrl; page++) {
        const json = (await fetchJson(nextUrl, "application/geo+json")) as {
          features?: GeoFeature[];
          links?: { rel?: string; href?: string }[];
        };
        const feats = json.features ?? [];
        for (const f of feats) {
          const p = f.properties ?? {};
          if (p["eind_registratie"]) continue;
          const id = String(f.id ?? p["lokaal_id"] ?? "");
          if (id && seen.has(id)) continue;
          if (!keep(f)) continue;
          if (id) seen.add(id);
          out.push(f);
        }
        const next = json.links?.find((l) => l.rel === "next")?.href ?? null;
        nextUrl = next && feats.length >= 1000 ? next : null;
      }
      done++;
      if (done % 4 === 0 || done === tiles.length) console.log(`    BGT ${collection}: ${done}/${tiles.length} tiles (${out.length} kept)`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}

/** The outline of the Amsterdam map in degrees and in metres of the national grid. */
async function amsterdamBox(repoRoot: string) {
  const cityJson = JSON.parse(await readFile(join(repoRoot, "packages/registry/cities/amsterdam/city.json"), "utf8"));
  const mapJson = JSON.parse(await readFile(join(repoRoot, "packages/registry/cities/amsterdam/map.json"), "utf8")) as CityMapFile;
  const city = parseCityDefinition(cityJson, "amsterdam");
  const { unproject } = cityProjection(city.map.origin);
  const [xMin = 0, xMax = 0, zMin = 0, zMax = 0] = mapJson.bounds;
  // Note: north is negative z, south is positive z
  const [latN, lonW] = unproject(xMin, zMin);
  const [latS, lonE] = unproject(xMax, zMax);
  const [rdW, rdS] = wgsToRd(latS, lonW);
  const [rdE, rdN] = wgsToRd(latN, lonE);
  const rdBox: [number, number, number, number] = [Math.floor(rdW), Math.floor(rdS), Math.ceil(rdE), Math.ceil(rdN)];
  return { lonW, latS, lonE, latN, rdBox };
}

/** Fetches and caches the steps and landings before the houses (BGT gebouwinstallatie). */
export async function fetchDoorSteps(repoRoot: string): Promise<GeoFeature[]> {
  const file = join(repoRoot, ".local/street/amsterdam/door-steps.json");
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8")) as GeoFeature[];
  const { rdBox } = await amsterdamBox(repoRoot);
  const steps = await fetchBgtTiles("gebouwinstallatie", rdBox, 1000, (f) => ["toegangstrap", "bordes"].includes(String(f.properties?.["plus_type"])));
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, JSON.stringify(steps));
  return steps;
}

/** Fetches and caches Amsterdam BAG ligplaatsen + BGT parking bays & street furniture. */
export async function fetchAmsterdamStreetRaw(repoRoot: string): Promise<StreetRawData> {
  const cacheDir = join(repoRoot, ".local/street/amsterdam");
  await mkdir(cacheDir, { recursive: true });
  const cacheFile = join(cacheDir, "raw_v2.json");
  if (existsSync(cacheFile)) {
    return JSON.parse(await readFile(cacheFile, "utf8")) as StreetRawData;
  }

  const { lonW, latS, lonE, latN, rdBox } = await amsterdamBox(repoRoot);
  const cached = async (name: string, load: () => Promise<GeoFeature[]>): Promise<GeoFeature[]> => {
    const p = join(cacheDir, name + ".json");
    if (existsSync(p)) return JSON.parse(await readFile(p, "utf8")) as GeoFeature[];
    const data = await load();
    await writeFile(p, JSON.stringify(data));
    return data;
  };

  const ligplaatsen = await cached("ligplaatsen", async () => {
    console.log(`Fetching Amsterdam BAG ligplaatsen in WGS [${lonW.toFixed(4)},${latS.toFixed(4)},${lonE.toFixed(4)},${latN.toFixed(4)}]...`);
    const list = await fetchBagLigplaatsen(lonW, latS, lonE, latN);
    console.log(`  BAG ligplaatsen: ${list.length}`);
    return list;
  });

  // Fetch BGT parkeervlak + paal + straatmeubilair across the map RD box in 1000 m tiles
  console.log(`Fetching PDOK BGT parkeervlak, paal, straatmeubilair in RD [${rdBox.join(",")}]...`);
  const [parkeervlak, palen, meubilair, roadsLocal, roadsReg, roadsPed] = await Promise.all([
    cached("parkeervlak", () => fetchBgtTiles("wegdeel", rdBox, 1000, (f) => f.properties?.["functie"] === "parkeervlak", "&functie=parkeervlak")),
    cached("palen", () => fetchBgtTiles("paal", rdBox, 1000, (f) => {
      const t = String(f.properties?.["plus_type"] ?? f.properties?.["type"] ?? "");
      return t === "lichtmast" || t === "afsluiter" || t === "verkeerspaal" || t === "paal";
    })),
    cached("meubilair", () => fetchBgtTiles("straatmeubilair", rdBox, 1000, () => true)),
    cached("roads_local", () => fetchBgtTiles("wegdeel", rdBox, 1000, () => true, "&functie=rijbaan%20lokale%20weg")),
    cached("roads_reg", () => fetchBgtTiles("wegdeel", rdBox, 1000, () => true, "&functie=rijbaan%20regionale%20weg")),
    cached("roads_ped", () => fetchBgtTiles("wegdeel", rdBox, 1000, () => true, "&functie=voetgangersgebied")),
  ]);
  const allRoads = [...roadsLocal, ...roadsReg, ...roadsPed];
  const roadsAsphalt: GeoFeature[] = [], roadsBrick: GeoFeature[] = [], roadsTiles: GeoFeature[] = [], roadsOpen: GeoFeature[] = [];
  for (const f of allRoads) {
    const fv = String(f.properties?.["fysiek_voorkomen"] ?? "").toLowerCase();
    const pfv = String(f.properties?.["plus_fysiek_voorkomen"] ?? "").toLowerCase();
    if (fv.includes("gesloten") || pfv.includes("asfalt")) roadsAsphalt.push(f);
    else if (pfv.includes("gebakken") || pfv.includes("klinker")) roadsBrick.push(f);
    else if (pfv.includes("tegel")) roadsTiles.push(f);
    else if (fv.includes("open")) roadsOpen.push(f);
  }
  console.log(`  BGT parkeervlak=${parkeervlak.length}, palen=${palen.length}, meubilair=${meubilair.length}, roads(a=${roadsAsphalt.length}, b=${roadsBrick.length}, t=${roadsTiles.length}, c=${roadsOpen.length})`);

  const raw: StreetRawData = { ligplaatsen, parkeervlak, palen, meubilair, roadsAsphalt, roadsBrick, roadsTiles, roadsOpen };
  await writeFile(cacheFile, JSON.stringify(raw));
  return raw;
}

export function hash2d(x: number, z: number, salt = 0): number {
  let h = (Math.imul(Math.round(x * 100), 0x9e3779b1) ^ Math.imul(Math.round(z * 100), 0x85ebca77) ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export const rand01 = (seed: number): number => (seed >>> 0) / 4294967296;

export interface OrientedRect { cx: number; cz: number; len: number; wid: number; yaw: number }

export function orientedRect(ring: readonly (readonly [number, number])[]): OrientedRect | null {
  if (ring.length < 3) return null;
  let bestArea = Infinity, best: OrientedRect | null = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz);
    if (d < 1e-4) continue;
    const ux = dx / d, uz = dz / d, vx = -uz, vz = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [px, pz] of ring) {
      const u = px * ux + pz * uz, v = px * vx + pz * vz;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const du = maxU - minU, dv = maxV - minV, area = du * dv;
    if (area < bestArea) {
      bestArea = area;
      const midU = (minU + maxU) * 0.5, midV = (minV + maxV) * 0.5;
      const cx = midU * ux + midV * vx, cz = midU * uz + midV * vz;
      best = du >= dv ? { cx, cz, len: du, wid: dv, yaw: Math.atan2(uz, ux) } : { cx, cz, len: dv, wid: du, yaw: Math.atan2(vz, vx) };
    }
  }
  return best;
}

export function projectRing(coords: readonly (readonly number[])[], project: (lat: number, lon: number) => readonly [number, number]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lon, lat] of coords) {
    if (lon === undefined || lat === undefined) continue;
    const [x, z] = project(lat, lon);
    out.push([x, z]);
  }
  return out;
}

export class SpatialGrid {
  private readonly cells = new Map<number, [number, number, number][]>();
  private readonly cell: number;
  constructor(cell = 4) { this.cell = cell; }
  private key(i: number, j: number): number { return (i + 4096) * 8192 + (j + 4096); }
  add(x: number, z: number, r = 0): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let list = this.cells.get(k);
    if (!list) this.cells.set(k, (list = []));
    list.push([x, z, r]);
  }
  near(x: number, z: number, dist: number): boolean {
    const i0 = Math.floor(x / this.cell), j0 = Math.floor(z / this.cell), span = Math.ceil((dist + 4) / this.cell);
    for (let i = i0 - span; i <= i0 + span; i++) for (let j = j0 - span; j <= j0 + span; j++) {
      for (const [px, pz, r] of this.cells.get(this.key(i, j)) ?? []) if (Math.hypot(px - x, pz - z) < dist + r) return true;
    }
    return false;
  }
}

export function extractRings(feat: GeoFeature): number[][][] {
  const g = feat.geometry;
  if (!g) return [];
  if (g.type === "Polygon") return [(g.coordinates as number[][][])[0] ?? []];
  if (g.type === "MultiPolygon") return (g.coordinates as number[][][][]).map((p) => p[0] ?? []);
  return [];
}

export function samplePolyline(points: readonly (readonly [number, number])[], step: number, grid: SpatialGrid): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let s = 0; s <= steps; s++) { const t = s / steps; grid.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0); }
  }
}

export function createBuildingIndex<T extends { index: number; hidden?: boolean; use?: string; box: readonly [number, number, number, number] }>(
  buildings: readonly T[],
  cell = 16,
): (x: number, z: number) => T[] {
  const buckets = new Map<string, T[]>();
  for (const b of buildings) {
    if (b.hidden || b.use === "houseboat") continue;
    const [l, r, n, f] = b.box;
    for (let ix = Math.floor(l / cell); ix <= Math.floor(r / cell); ix++)
      for (let iz = Math.floor(n / cell); iz <= Math.floor(f / cell); iz++) {
        const k = `${ix}_${iz}`; let list = buckets.get(k);
        if (!list) buckets.set(k, (list = []));
        list.push(b);
      }
  }
  return (x: number, z: number): T[] => {
    const seen = new Set<number>(), out: T[] = [];
    const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const b of buckets.get(`${ix + dx}_${iz + dz}`) ?? []) if (!seen.has(b.index)) { seen.add(b.index); out.push(b); }
    }
    return out;
  };
}

export function createObstacleIndex(points: readonly [number, number, number][], cell = 8): (x: number, z: number) => [number, number, number][] {
  const buckets = new Map<string, [number, number, number][]>();
  for (const pt of points) {
    const k = `${Math.floor(pt[0] / cell)}_${Math.floor(pt[1] / cell)}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    list.push(pt);
  }
  return (x: number, z: number): [number, number, number][] => {
    const out: [number, number, number][] = [];
    const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = buckets.get(`${ix + dx}_${iz + dz}`);
      if (list) for (const pt of list) out.push(pt);
    }
    return out;
  };
}

export function createCarBoxIndex(cell = 6) {
  const buckets = new Map<string, [number, number, number, number, number][]>();
  return {
    all: () => [...buckets.values()].flat(),
    add(x: number, z: number, yaw: number, l: number, w: number): void {
      const k = `${Math.floor(x / cell)}_${Math.floor(z / cell)}`;
      let list = buckets.get(k);
      if (!list) buckets.set(k, (list = []));
      list.push([x, z, yaw, l, w]);
    },
    near(x: number, z: number): [number, number, number, number, number][] {
      const out: [number, number, number, number, number][] = [];
      const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const list = buckets.get(`${ix + dx}_${iz + dz}`);
        if (list) for (const c of list) out.push(c);
      }
      return out;
    },
  };
}
