// Fetches and caches city 360-degree panoramas (water + street) for facade baking.
// Usage:
//   node --conditions=noopolis-source scripts/city-facades-fetch.ts amsterdam --area v1
//   node --conditions=noopolis-source scripts/city-facades-fetch.ts amsterdam --area v1,v2,v3
//   node --conditions=noopolis-source scripts/city-facades-fetch.ts amsterdam --bbox 52.371,4.882,52.379,4.892
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FacadePanoMeta } from "./city-facades-rectify.ts";

interface ApiPano {
  pano_id: string;
  surface_type: string;
  timestamp: string;
  mission_year: string;
  geometry: { coordinates: [number, number, number] };
  _links: { equirectangular_medium?: { href: string }; equirectangular_full?: { href: string } };
}

interface Bbox { minLat: number; minLon: number; maxLat: number; maxLon: number }

// Named proof & district areas in Amsterdam (WGS84 lat/lon).
export const AMSTERDAM_AREAS: Readonly<Record<string, Bbox>> = {
  // V1: Keizersgracht at De Rode Hoed (both banks + bridges north and south)
  v1: { minLat: 52.3762, minLon: 4.8862, maxLat: 52.3782, maxLon: 4.8890 },
  // V2: Herengracht east canal row & surrounding Brouwersgracht/Singel blocks
  v2: { minLat: 52.3756, minLon: 4.8884, maxLat: 52.3788, maxLon: 4.8918 },
  // V3: Westerkerk / Keizersgracht / Prinsengracht / Herengracht central canal ring
  v3: { minLat: 52.3715, minLon: 4.8815, maxLat: 52.3785, maxLon: 4.8920 },
  // Full central canal ring + Jordaan
  canals: { minLat: 52.3645, minLon: 4.8780, maxLat: 52.3810, maxLon: 4.9020 },
};

// Known overcast winter/spring canal missions (diffuse daylight, minimal cast shadows, bare trees).
const OVERCAST_PREFIXES = ["TMX7316010203-000205", "TMX7316010203-000355"];
const WINTER_MONTHS = new Set(["11", "12", "01", "02", "03"]);

function isOvercast(id: string): boolean {
  return OVERCAST_PREFIXES.some((pre) => id.startsWith(pre));
}

function isWinter(ts: string): boolean {
  return WINTER_MONTHS.has(ts.slice(5, 7));
}

async function fetchJson(url: string): Promise<{ _embedded?: { panoramas?: ApiPano[] } }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.json() as { _embedded?: { panoramas?: ApiPano[] } };
}

function distM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dy = (lat2 - lat1) * 111_132;
  const dx = (lon2 - lon1) * 111_412 * Math.cos(lat1 * Math.PI / 180);
  return Math.hypot(dx, dy);
}

// Spatially thin a list of panos so kept panos are at least `minSpacingM` apart (keeping higher-priority ones first).
function spatialThin(panos: ApiPano[], minSpacingM: number): ApiPano[] {
  const kept: ApiPano[] = [];
  for (const p of panos) {
    const [lon, lat] = p.geometry.coordinates;
    if (kept.some((k) => distM(lat, lon, k.geometry.coordinates[1], k.geometry.coordinates[0]) < minSpacingM)) continue;
    kept.push(p);
  }
  return kept;
}

async function downloadFile(url: string, dest: string): Promise<void> {
  if (existsSync(dest)) return;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
}

async function runPool<T>(items: readonly T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (i < items.length) {
      const cur = items[i++]!;
      await fn(cur);
    }
  });
  await Promise.all(workers);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityId = args[0] && !args[0].startsWith("--") ? args[0] : "amsterdam";
  const areaFlag = args.indexOf("--area");
  const bboxFlag = args.indexOf("--bbox");
  const boxes: Bbox[] = [];
  if (bboxFlag >= 0 && args[bboxFlag + 1]) {
    const [minLat, minLon, maxLat, maxLon] = args[bboxFlag + 1]!.split(",").map(Number);
    boxes.push({ minLat: minLat!, minLon: minLon!, maxLat: maxLat!, maxLon: maxLon! });
  } else {
    const names = (areaFlag >= 0 && args[areaFlag + 1] ? args[areaFlag + 1]! : "v1").split(",");
    for (const n of names) {
      const b = AMSTERDAM_AREAS[n.trim()];
      if (!b) throw new Error(`Unknown area "${n}". Use: ${Object.keys(AMSTERDAM_AREAS).join(", ")}`);
      boxes.push(b);
    }
  }

  const cacheDir = path.resolve("../../.local/panos", cityId);
  const imgDir = path.join(cacheDir, "img");
  mkdirSync(imgDir, { recursive: true });
  const indexPath = path.join(cacheDir, "index.json");
  const existing = new Map<string, FacadePanoMeta & { url: string }>();
  if (existsSync(indexPath)) {
    for (const item of JSON.parse(readFileSync(indexPath, "utf8")) as (FacadePanoMeta & { url: string })[]) {
      existing.set(item.id, item);
    }
  }

  const waterFound = new Map<string, ApiPano>();
  const streetFound = new Map<string, ApiPano>();

  // Sample grid points across each bbox (~65m step, radius=55m covers every canal & street cleanly)
  const samplePts: [number, number][] = [];
  for (const b of boxes) {
    const stepLat = 65 / 111_132;
    const stepLon = 65 / (111_412 * Math.cos(((b.minLat + b.maxLat) / 2) * Math.PI / 180));
    for (let lat = b.minLat; lat <= b.maxLat + stepLat * 0.2; lat += stepLat) {
      for (let lon = b.minLon; lon <= b.maxLon + stepLon * 0.2; lon += stepLon) {
        samplePts.push([lat, lon]);
      }
    }
  }
  console.log(`Querying Amsterdam Panorama API at ${samplePts.length} sample points...`);

  await runPool(samplePts, 4, async ([lat, lon]) => {
    const qBase = `near=${lon.toFixed(6)},${lat.toFixed(6)}&radius=55&srid=4326&page_size=40`;
    try {
      const wData = await fetchJson(`https://api.data.amsterdam.nl/panorama/panoramas/?${qBase}&tags=surface-water`);
      for (const p of wData._embedded?.panoramas ?? []) waterFound.set(p.pano_id, p);
    } catch { /* ignore transient point timeout */ }
    try {
      const lData = await fetchJson(`https://api.data.amsterdam.nl/panorama/panoramas/?${qBase}&newest_in_range=true`);
      for (const p of lData._embedded?.panoramas ?? []) {
        if (p.surface_type === "L") streetFound.set(p.pano_id, p);
      }
    } catch { /* ignore */ }
  });

  // Prioritize overcast winter water panos, then winter 2021 water panos, then other water panos.
  const scoreWater = (p: ApiPano): number =>
    (isOvercast(p.pano_id) ? 100 : 0) + (isWinter(p.timestamp) ? 40 : 0) + Number(p.mission_year || 0) * 0.01;
  const sortedWater = [...waterFound.values()].sort((a, b) => scoreWater(b) - scoreWater(a));
  // Keep overcast water panos at 10m spacing, plus non-overcast winter water where overcast is missing.
  const keptOvercast = spatialThin(sortedWater.filter((p) => isOvercast(p.pano_id)), 9);
  const keptWater = [...keptOvercast];
  for (const p of sortedWater) {
    if (isOvercast(p.pano_id)) continue;
    const [lon, lat] = p.geometry.coordinates;
    if (keptWater.some((k) => distM(lat, lon, k.geometry.coordinates[1], k.geometry.coordinates[0]) < 10)) continue;
    keptWater.push(p);
  }

  // Prefer winter/spring street panos where available, else newest 2025 car panos, thinned to 11m.
  const scoreStreet = (p: ApiPano): number => (isWinter(p.timestamp) ? 50 : 0) + Number(p.mission_year || 0);
  const sortedStreet = [...streetFound.values()].sort((a, b) => scoreStreet(b) - scoreStreet(a));
  const keptStreet = spatialThin(sortedStreet, 11);

  const selected = [...keptWater, ...keptStreet];
  console.log(`Selected ${keptWater.length} water (${keptOvercast.length} overcast) + ${keptStreet.length} street = ${selected.length} panos.`);

  for (const p of selected) {
    const url = p._links.equirectangular_medium?.href;
    if (!url) continue;
    const file = `${p.pano_id}_4000.jpg`;
    existing.set(p.pano_id, {
      id: p.pano_id,
      file,
      lon: p.geometry.coordinates[0],
      lat: p.geometry.coordinates[1],
      zEllip: p.geometry.coordinates[2] ?? 0,
      surface: p.surface_type === "W" ? "W" : "L",
      date: p.timestamp.slice(0, 10),
      overcast: isOvercast(p.pano_id),
      url,
    });
  }

  const toDownload = selected
    .map((p) => existing.get(p.pano_id))
    .filter((m): m is FacadePanoMeta & { url: string } => !!m && !existsSync(path.join(imgDir, m.file)));
  console.log(`Downloading ${toDownload.length} new panorama images (cached: ${selected.length - toDownload.length})...`);
  let done = 0;
  await runPool(toDownload, 6, async (item) => {
    try {
      await downloadFile(item.url, path.join(imgDir, item.file));
    } catch (err) {
      console.warn(`Warn: failed ${item.id}:`, err instanceof Error ? err.message : String(err));
    }
    if (++done % 20 === 0 || done === toDownload.length) console.log(`  downloaded ${done}/${toDownload.length}`);
  });

  writeFileSync(indexPath, JSON.stringify([...existing.values()], null, 2));
  console.log(`Updated cache index: ${indexPath} (${existing.size} total panos).`);
}

if (process.argv[1]?.endsWith("city-facades-fetch.ts")) {
  await main();
}
