// Fetches open Dutch city data for real yards, gardens, sheds, walls, fences and trees:
//   - PDOK BGT OGC API (onbegroeidterreindeel, begroeidterreindeel, scheiding_lijn, scheiding_vlak, pand)
//   - PDOK AHN WCS 0.5 m (dsm_05m, dtm_05m)
//   - PDOK Beeldmateriaal WMS (2025_ortho25 summer RGB, 2025_ortho25IR summer CIR, 2025_orthoHR winter RGB, 2025_orthoHRIR winter CIR)
// Caches tiles in .local/yards/<cityId>/ (gitignored).
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-yards-fetch.ts amsterdam [--bbox west,south,east,north] [--tile 400]
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { rdToWgs84 } from "./city-roofs-bag.ts";

export interface RdTile {
  id: string;
  west: number;
  south: number;
  east: number;
  north: number;
}

const BGT_COLLECTIONS = [
  "onbegroeidterreindeel",
  "begroeidterreindeel",
  "scheiding_lijn",
  "scheiding_vlak",
  "pand",
] as const;

export function wgsToRd(lat: number, lon: number): [number, number] {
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

function pointInRing([x, z]: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

async function fetchWithRetry(url: string, accept?: string): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, {
        ...(accept ? { headers: { Accept: accept } } : {}),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return res;
      if (res.status >= 500 || res.status === 429) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchBgtCollection(col: string, wgsBbox: string): Promise<unknown[]> {
  const features: unknown[] = [];
  let nextUrl: string | null =
    `https://api.pdok.nl/lv/bgt/ogc/v1/collections/${col}/items?bbox=${wgsBbox}&limit=1000&f=json`;
  for (let page = 0; page < 15 && nextUrl; page++) {
    const res = await fetchWithRetry(nextUrl, "application/geo+json");
    const json = (await res.json()) as {
      features?: { properties?: { eind_registratie?: string | null } }[];
      links?: { rel?: string; href?: string }[];
    };
    for (const f of json.features ?? []) {
      if (!f.properties?.eind_registratie) features.push(f);
    }
    const next = json.links?.find((l) => l.rel === "next")?.href;
    nextUrl = next && (json.features?.length ?? 0) > 0 ? next : null;
  }
  return features;
}

async function fetchTile(tile: RdTile, outDir: URL): Promise<void> {
  const dir = new URL(`${tile.id}/`, outDir);
  await mkdir(dir, { recursive: true });
  const donePath = new URL("meta.json", dir);
  if (existsSync(donePath)) return;

  const [latS, lonW] = rdToWgs84(tile.west, tile.south);
  const [latN, lonE] = rdToWgs84(tile.east, tile.north);
  const wgsBbox = `${lonW.toFixed(6)},${latS.toFixed(6)},${lonE.toFixed(6)},${latN.toFixed(6)}`;
  const rdBbox = `${tile.west},${tile.south},${tile.east},${tile.north}`;
  const spanX = tile.east - tile.west;
  const spanY = tile.north - tile.south;
  const imgW = Math.round(spanX * 4);
  const imgH = Math.round(spanY * 4);

  const bgtData: Record<string, unknown[]> = {};
  for (const col of BGT_COLLECTIONS) {
    bgtData[col] = await fetchBgtCollection(col, wgsBbox);
  }
  await writeFile(new URL("bgt.json", dir), JSON.stringify(bgtData));

  const wcs = (cov: string): string =>
    `https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${cov}&format=image/tiff&subset=x(${tile.west},${tile.east})&subset=y(${tile.south},${tile.north})`;
  const wmsRgb = (layer: string): string =>
    `https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:28992&bbox=${rdBbox}&width=${imgW}&height=${imgH}&format=image/jpeg`;
  const wmsCir = (layer: string): string =>
    `https://service.pdok.nl/hwh/luchtfotocir/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:28992&bbox=${rdBbox}&width=${imgW}&height=${imgH}&format=image/jpeg`;

  const downloads: [string, string][] = [
    ["dsm.tif", wcs("dsm_05m")],
    ["dtm.tif", wcs("dtm_05m")],
    ["summer-rgb.jpg", wmsRgb("2025_ortho25")],
    ["summer-cir.jpg", wmsCir("2025_ortho25IR")],
    ["winter-rgb.jpg", wmsRgb("2025_orthoHR")],
    ["winter-cir.jpg", wmsCir("2025_orthoHRIR")],
  ];
  await Promise.all(
    downloads.map(async ([name, url]) => {
      const target = new URL(name, dir);
      if (existsSync(target)) return;
      const res = await fetchWithRetry(url);
      await writeFile(target, Buffer.from(await res.arrayBuffer()));
    }),
  );

  await writeFile(donePath, JSON.stringify({ ...tile, imgW, imgH }) + "\n");
}

export async function fetchCityYards(id: string, bboxArg?: string, tileSize = 400): Promise<void> {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
  const mapFile = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
  const outline = decodeRuns(mapFile.outline)[0] ?? [];
  const { project } = cityProjection(city.map.origin);

  const outDir = new URL(`../../../.local/yards/${id}/`, import.meta.url);
  await mkdir(outDir, { recursive: true });

  const tiles: RdTile[] = [];
  if (bboxArg) {
    const [west, south, east, north] = bboxArg.split(",").map(Number);
    if (!Number.isFinite(west) || !Number.isFinite(south) || !Number.isFinite(east) || !Number.isFinite(north)) {
      throw new Error("Invalid --bbox west,south,east,north");
    }
    for (let x = west!; x < east!; x += tileSize) {
      for (let y = south!; y < north!; y += tileSize) {
        const x1 = Math.min(east!, x + tileSize);
        const y1 = Math.min(north!, y + tileSize);
        tiles.push({ id: `${x}_${y}_${x1}_${y1}`, west: x, south: y, east: x1, north: y1 });
      }
    }
  } else {
    const [lat0, lon0] = city.map.origin;
    const mPerDegLat = 111_320;
    const mPerDegLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [sx, sz] of outline) {
      const lat = lat0 - (sz * mapFile.unit) / mPerDegLat;
      const lon = lon0 + (sx * mapFile.unit) / mPerDegLon;
      const [rx, ry] = wgsToRd(lat, lon);
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const x0 = Math.floor(minX / tileSize) * tileSize;
    const y0 = Math.floor(minY / tileSize) * tileSize;
    for (let x = x0; x < maxX; x += tileSize) {
      for (let y = y0; y < maxY; y += tileSize) {
        const x1 = x + tileSize, y1 = y + tileSize;
        let hits = false;
        for (let sx = 0; sx <= 2 && !hits; sx++) {
          for (let sy = 0; sy <= 2 && !hits; sy++) {
            const [lat, lon] = rdToWgs84(x + (tileSize * sx) / 2, y + (tileSize * sy) / 2);
            if (pointInRing(project(lat, lon), outline)) hits = true;
          }
        }
        if (hits) tiles.push({ id: `${x}_${y}_${x1}_${y1}`, west: x, south: y, east: x1, north: y1 });
      }
    }
  }

  console.log(`Fetching ${tiles.length} yard tile(s) for ${id}...`);
  let done = 0;
  const concurrency = 4;
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, tiles.length) }, async () => {
      while (cursor < tiles.length) {
        const tile = tiles[cursor++]!;
        await fetchTile(tile, outDir);
        done++;
        console.log(`  [${done}/${tiles.length}] ${tile.id}`);
      }
    }),
  );
  console.log("Done fetching yard tiles.");
}

if (process.argv[1]?.endsWith("city-map-bake-yards-fetch.ts")) {
  const args = process.argv.slice(2);
  const id = args[0] ?? "amsterdam";
  let bbox: string | undefined;
  let tileSize = 400;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--bbox") bbox = args[++i];
    else if (args[i] === "--tile") tileSize = Number(args[++i]) || 400;
  }
  await fetchCityYards(id, bbox, tileSize);
}
