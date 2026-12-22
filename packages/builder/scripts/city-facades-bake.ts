// Bakes real photo-rectified + restored house facades into per-zone WebP atlases + manifest.json.
// Usage:
//   node --conditions=noopolis-source scripts/city-facades-bake.ts amsterdam --area belt --pilot ../../.local/pilot-r3/model-a
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { CITY_UNIT } from "@noopolis/model";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import { cityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { dressedShells, skippedBuilding } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { landmarkOwner } from "../src/worlds/engines/street/three/city-backdrop-landmarks.ts";
import { inFootprint } from "../src/worlds/shared/layout/index.ts";
import type { PhotoFacadeAtlasEntry, PhotoFacadeEdge, PhotoFacadesManifest } from "../src/worlds/shared/three/photo-facade-types.ts";
import { AMSTERDAM_AREAS } from "./city-facades-fetch.ts";
import { loadRestoredPilotFacade, type PilotMetaEntry } from "./city-facades-pilot.ts";
import { buildFallbackStyles } from "./city-facades-tone.ts";
import { collectUnifiedFronts, type UnifiedFrontTarget } from "./city-facades-unify.ts";
import {
  AMSTERDAM_STREET_ELLIP_Z, LAND_CAMERA_HEIGHT_M, rectifyFrontEdge,
  type DecodedFacadePano, type FacadePanoMeta, type RectifiedFacade,
} from "./city-facades-rectify.ts";

const ZONE_SIZE = 48; // tight spatial sub-zone (~115 m) so near/far distance LOD keeps first view <= 5 MB
const ATLAS_SIZE = 1024;
const PILOT_ATLAS_SIZE = 2048; // true 64 px/m crispness for near-camera restored pilot fronts
const PHONE_SIZE = 512;
const CANAL_PX_PER_M = 34;
const STREET_PX_PER_M = 22;
const PAD = 2;
const PANO_CACHE_LIMIT = 48;

function decodeJpeg(filePath: string): { w: number; h: number; rgb: Uint8Array } {
  const probe = execFileSync("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", filePath,
  ], { encoding: "utf8" }).trim();
  const [wStr, hStr] = probe.split("x");
  const w = Number(wStr), h = Number(hStr);
  const raw = execFileSync("ffmpeg", [
    "-v", "error", "-i", filePath, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
  ], { maxBuffer: w * h * 3 + 1024 * 1024 });
  return { w, h, rgb: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) };
}

function encodeWebp(rgba: Uint8Array, w: number, h: number, outPath: string, quality: number, resizeTo?: number): void {
  const tmpPng = outPath + ".tmp.png";
  const png = new PNG({ width: w, height: h });
  png.data = Buffer.from(rgba);
  writeFileSync(tmpPng, PNG.sync.write(png));
  const args = ["-quiet", "-q", String(quality), "-alpha_q", "100"];
  if (resizeTo) args.push("-resize", String(resizeTo), String(resizeTo));
  args.push(tmpPng, "-o", outPath);
  execFileSync("cwebp", args);
  unlinkSync(tmpPng);
}

function fitPatch(fac: RectifiedFacade, maxW: number, maxH: number): { w: number; h: number; rgba: Uint8Array } {
  if (fac.width <= maxW && fac.height <= maxH) return { w: fac.width, h: fac.height, rgba: fac.rgba };
  const scale = Math.min(maxW / fac.width, maxH / fac.height);
  const nw = Math.max(16, Math.round(fac.width * scale)), nh = Math.max(16, Math.round(fac.height * scale));
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(fac.height - 1, Math.floor((y + 0.5) * fac.height / nh));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(fac.width - 1, Math.floor((x + 0.5) * fac.width / nw));
      const si = (sy * fac.width + sx) * 4, di = (y * nw + x) * 4;
      out[di] = fac.rgba[si]!; out[di + 1] = fac.rgba[si + 1]!; out[di + 2] = fac.rgba[si + 2]!; out[di + 3] = fac.rgba[si + 3]!;
    }
  }
  return { w: nw, h: nh, rgba: out };
}

interface BakedItem {
  edge: UnifiedFrontTarget;
  fac: RectifiedFacade;
  patch: { w: number; h: number; rgba: Uint8Array };
  zoneKey: string;
  atlasDim: number;
}

function sampleGableSub(gable: readonly number[], t0: number, t1: number): number[] {
  const n = gable.length - 1;
  if (n <= 0) return [...gable];
  const out: number[] = [];
  for (let i = 0; i < 9; i++) {
    const t = t0 + (t1 - t0) * (i / 8);
    const f = Math.max(0, Math.min(n, t * n));
    const idx = Math.min(n - 1, Math.floor(f));
    const v = gable[idx]! * (1 - (f - idx)) + gable[idx + 1]! * (f - idx);
    out.push(Math.round(v * 10) / 10);
  }
  return out;
}

function packZoneSheets(
  zoneKey: string, items: BakedItem[], outDir: string, atlasSize: number, phoneSize: number,
): { atlases: PhotoFacadeAtlasEntry[]; edges: PhotoFacadeEdge[] } {
  items.sort((a, b) => {
    const ax = Math.floor((a.edge.leftPt[0] + a.edge.rightPt[0]) / 24);
    const bx = Math.floor((b.edge.leftPt[0] + b.edge.rightPt[0]) / 24);
    if (ax !== bx) return ax - bx;
    return (a.edge.leftPt[1] + a.edge.rightPt[1]) - (b.edge.leftPt[1] + b.edge.rightPt[1]);
  });
  const sheets: { id: string; rgba: Uint8Array; box: [number, number, number, number]; entries: PhotoFacadeEdge[] }[] = [];
  let curSheet: typeof sheets[number] | null = null;
  let cx = PAD, cy = PAD, shelfH = 0;

  const openSheet = (): typeof sheets[number] => {
    const idx = sheets.length;
    const id = idx === 0 ? zoneKey : `${zoneKey}_${idx}`;
    const rgba = new Uint8Array(atlasSize * atlasSize * 4);
    const sheet = { id, rgba, box: [Infinity, -Infinity, Infinity, -Infinity] as [number, number, number, number], entries: [] as PhotoFacadeEdge[] };
    sheets.push(sheet);
    cx = PAD; cy = PAD; shelfH = 0;
    return sheet;
  };

  const r1 = (n: number) => Math.round(n * 10) / 10;
  for (const item of items) {
    const { w, h, rgba } = item.patch;
    if (!curSheet) curSheet = openSheet();
    if (cx + w + PAD > atlasSize) { cy += shelfH + PAD; cx = PAD; shelfH = 0; }
    if (cy + h + PAD > atlasSize) curSheet = openSheet();

    const dst = curSheet.rgba;
    for (let y = -1; y <= h; y++) {
      const sy = Math.max(0, Math.min(h - 1, y));
      const dy = cy + y;
      if (dy < 0 || dy >= atlasSize) continue;
      for (let x = -1; x <= w; x++) {
        const sx = Math.max(0, Math.min(w - 1, x));
        const dx = cx + x;
        if (dx < 0 || dx >= atlasSize) continue;
        const si = (sy * w + sx) * 4, di = (dy * atlasSize + dx) * 4;
        dst[di] = rgba[si]!; dst[di + 1] = rgba[si + 1]!; dst[di + 2] = rgba[si + 2]!; dst[di + 3] = rgba[si + 3]!;
      }
    }

    const { edge, fac } = item;
    for (const pt of [edge.leftPt, edge.rightPt]) {
      curSheet.box[0] = Math.min(curSheet.box[0], pt[0]);
      curSheet.box[1] = Math.max(curSheet.box[1], pt[0]);
      curSheet.box[2] = Math.min(curSheet.box[2], pt[1]);
      curSheet.box[3] = Math.max(curSheet.box[3], pt[1]);
    }
    const u0 = (cx + 0.5) / atlasSize, u1 = (cx + w - 0.5) / atlasSize;
    const vTop = 1 - (cy + 0.5) / atlasSize;
    const vBot = 1 - (cy + h - 0.5) / atlasSize;

    for (const m of edge.members) {
      const mu0 = u0 + (u1 - u0) * m.uFrac0, mu1 = u0 + (u1 - u0) * m.uFrac1;
      const s0M = m.uFrac0 * edge.widthM, s1M = m.uFrac1 * edge.widthM, subW = s1M - s0M;
      const subWins: [number, number, number, number, number][] = [];
      if (!m.isJog) {
        for (const [wx0, wx1, wy0, wy1, fl] of fac.windows) {
          const mid = (wx0 + wx1) * 0.5;
          if (mid < s0M || mid > s1M) continue;
          const lx0 = Math.max(0.02, wx0 - s0M), lx1 = Math.min(subW - 0.02, wx1 - s0M);
          if (lx1 - lx0 >= 0.34) subWins.push([r1(lx0), r1(lx1), r1(wy0), r1(wy1), fl]);
        }
      }
      const subHoists = m.isJog ? [] : fac.hoists.filter((hx) => hx >= s0M && hx <= s1M).map((hx) => r1(hx - s0M));
      curSheet.entries.push({
        b: edge.buildingIndex, e: m.edgeIndex, z: curSheet.id, h: fac.maxHM, flip: m.flip,
        uv: [Number(mu0.toFixed(4)), Number(vBot.toFixed(4)), Number(mu1.toFixed(4)), Number(vTop.toFixed(4))],
        rgb: fac.wallRgb, trim: fac.trimRgb,
        gable: sampleGableSub(fac.gableTopM, m.uFrac0, m.uFrac1),
        wins: subWins,
        ...(subHoists.length ? { hoists: subHoists } : {}),
        ...(fac.splitH ? { splitH: fac.splitH } : {}),
      });
    }
    cx += w + PAD;
    if (h > shelfH) shelfH = h;
  }

  const atlases: PhotoFacadeAtlasEntry[] = [], edges: PhotoFacadeEdge[] = [];
  for (const s of sheets) {
    const file = `${s.id}.webp`, phoneFile = `${s.id}_sm.webp`;
    encodeWebp(s.rgba, atlasSize, atlasSize, path.join(outDir, file), 84);
    encodeWebp(s.rgba, atlasSize, atlasSize, path.join(outDir, phoneFile), 72, phoneSize);
    atlases.push({ id: s.id, box: s.box.map((n) => Math.round(n * 10) / 10) as [number, number, number, number], file, phoneFile, width: atlasSize, height: atlasSize });
    edges.push(...s.entries);
  }
  return { atlases, edges };
}

function main(): void {
  const args = process.argv.slice(2);
  const cityId = args[0] && !args[0].startsWith("--") ? args[0] : "amsterdam";
  const areaFlag = args.indexOf("--area");
  const areaNames = (areaFlag >= 0 && args[areaFlag + 1] ? args[areaFlag + 1]! : "v1").split(",");
  const pilotFlag = args.indexOf("--pilot");
  const pilotDir = pilotFlag >= 0 && args[pilotFlag + 1] ? path.resolve(args[pilotFlag + 1]!) : "";
  const pilotMetaMap = new Map<number, PilotMetaEntry>();
  if (pilotDir) {
    const metaPath = path.join(path.dirname(pilotDir), "pilot-meta.json");
    if (existsSync(metaPath)) {
      const list = JSON.parse(readFileSync(metaPath, "utf8")) as PilotMetaEntry[];
      for (const m of list) pilotMetaMap.set(m.b, m);
      console.log(`Loaded ${pilotMetaMap.size} restored 64 px/m pilot facade specs from ${pilotDir}`);
    }
  }

  const boxes = areaNames.map((n) => {
    const b = AMSTERDAM_AREAS[n.trim()];
    if (!b) throw new Error(`Unknown area "${n}"`);
    return b;
  });

  const city = cityById(cityId);
  const map = cityMap(cityId);
  const cacheDir = path.resolve("../../.local/panos", cityId);
  const imgDir = path.join(cacheDir, "img");
  const indexPath = path.join(cacheDir, "index.json");
  if (!existsSync(indexPath)) throw new Error(`No cached panos at ${indexPath}. Run city-facades-fetch.ts first.`);

  const allMeta = JSON.parse(readFileSync(indexPath, "utf8")) as FacadePanoMeta[];
  const inAnyBox = (lat: number, lon: number, padDeg = 0.0007): boolean =>
    boxes.some((b) => lat >= b.minLat - padDeg && lat <= b.maxLat + padDeg && lon >= b.minLon - padDeg && lon <= b.maxLon + padDeg);

  interface IndexedPano { readonly meta: FacadePanoMeta; readonly cx: number; readonly cz: number; readonly cyM: number; }
  const indexed: IndexedPano[] = allMeta
    .filter((m) => inAnyBox(m.lat, m.lon) && existsSync(path.join(imgDir, m.file)))
    .map((meta) => {
      const [cx, cz] = city.projection.project(meta.lat, meta.lon);
      return { meta, cx, cz, cyM: meta.zEllip > 0 ? meta.zEllip - AMSTERDAM_STREET_ELLIP_Z : LAND_CAMERA_HEIGHT_M };
    });
  const waterIdx = indexed.filter((p) => p.meta.surface === "W");
  const streetIdx = indexed.filter((p) => p.meta.surface === "L");
  console.log(`Indexed ${waterIdx.length} water + ${streetIdx.length} street panoramas.`);

  const panoCache = new Map<string, DecodedFacadePano | null>();
  const decodePano = (item: IndexedPano): DecodedFacadePano | null => {
    const hit = panoCache.get(item.meta.id);
    if (hit !== undefined) { panoCache.delete(item.meta.id); panoCache.set(item.meta.id, hit); return hit; }
    let res: DecodedFacadePano | null = null;
    try {
      const { w, h, rgb } = decodeJpeg(path.join(imgDir, item.meta.file));
      res = { meta: item.meta, w, h, rgb, cx: item.cx, cz: item.cz, cyM: item.cyM };
    } catch { res = null; }
    if (panoCache.size >= PANO_CACHE_LIMIT) {
      const oldest = panoCache.keys().next().value;
      if (oldest !== undefined) panoCache.delete(oldest);
    }
    panoCache.set(item.meta.id, res);
    return res;
  };

  const emptySkip = new Set<number>();
  const outlineOf = (part: MapBuilding): MapBuilding | undefined =>
    part.partOf === undefined ? undefined : map.buildings[part.partOf];
  const candidates: MapBuilding[] = [];
  for (const b of map.buildings) {
    if (skippedBuilding(b, emptySkip) || b.use === "houseboat") continue;
    if (landmarkOwner(map, b, outlineOf(b))) continue;
    const [lat, lon] = city.projection.unproject(b.centre[0], b.centre[1]);
    if (inAnyBox(lat, lon, 0)) candidates.push(b);
  }
  const aroundSet = new Set<MapBuilding>(candidates);
  for (const b of candidates) {
    for (const nb of map.buildingsNear(b.centre[0], b.centre[1], 18)) {
      if (!skippedBuilding(nb, emptySkip) && nb.use !== "houseboat") aroundSet.add(nb);
    }
  }
  const { drawn, party } = dressedShells(candidates, [...aroundSet], outlineOf, map, false);

  const hasLineOfSight = (mx: number, mz: number, outX: number, outZ: number, px: number, pz: number, selfIdx: number): boolean => {
    const sx = mx + outX * 0.35, sz = mz + outZ * 0.35;
    const midX = (sx + px) / 2, midZ = (sz + pz) / 2, reach = Math.hypot(px - sx, pz - sz) / 2 + 1;
    const blockers = map.buildingsNear(midX, midZ, reach);
    for (let k = 1; k <= 6; k++) {
      const t = k / 7;
      const qx = sx + (px - sx) * t, qz = sz + (pz - sz) * t;
      for (const nb of blockers) {
        if (nb.index === selfIdx || nb.hidden || nb.outline || nb.use === "houseboat") continue;
        if (qx >= nb.box[0] && qx <= nb.box[1] && qz >= nb.box[2] && qz <= nb.box[3] && inFootprint([qx, qz], nb.rings)) return false;
      }
    }
    return true;
  };

  const sightPoints = indexed.map((p) => ({ cx: p.cx, cz: p.cz, surface: p.meta.surface }));
  const targets = collectUnifiedFronts(drawn, party, sightPoints, hasLineOfSight);
  targets.sort((a, b) => {
    const ax = Math.floor((a.leftPt[0] + a.rightPt[0]) / 24), bx = Math.floor((b.leftPt[0] + b.rightPt[0]) / 24);
    if (ax !== bx) return ax - bx;
    return (a.leftPt[1] + a.rightPt[1]) - (b.leftPt[1] + b.rightPt[1]);
  });
  console.log(`Collected ${targets.length} unified front spans (stepped bay slabs closed). Baking...`);

  const byZone = new Map<string, BakedItem[]>();
  const colors: Record<string, readonly [number, number, number]> = {};
  let bakedCount = 0, pilotCount = 0;

  for (const edge of targets) {
    const pilotLoaded = pilotDir ? loadRestoredPilotFacade(edge, pilotDir, pilotMetaMap) : null;
    if (pilotLoaded) {
      // Match pilot front onto the canal-facing unified front of this building (width within 25%)
      const pm = pilotMetaMap.get(edge.buildingIndex)!;
      if (Math.abs(edge.widthM - pm.widthM) / Math.max(1, pm.widthM) < 0.25) {
        const patch = fitPatch(pilotLoaded.fac, 1180, 1280);
        const zoneKey = `pilot_${pilotLoaded.cam}`;
        const list = byZone.get(zoneKey) ?? [];
        list.push({ edge, fac: pilotLoaded.fac, patch, zoneKey, atlasDim: PILOT_ATLAS_SIZE });
        byZone.set(zoneKey, list);
        colors[String(edge.buildingIndex)] = pilotLoaded.fac.wallRgb;
        pilotCount++; bakedCount++;
        continue;
      }
    }

    const mx = (edge.leftPt[0] + edge.rightPt[0]) / 2, mz = (edge.leftPt[1] + edge.rightPt[1]) / 2;
    const [outX, outZ] = edge.outNormal;
    const pickNear = (list: readonly IndexedPano[], maxDist: number, limit: number): DecodedFacadePano[] => {
      const hits: { item: IndexedPano; score: number }[] = [];
      for (const p of list) {
        const vx = (p.cx - mx) * CITY_UNIT, vz = (p.cz - mz) * CITY_UNIT;
        const dist = Math.hypot(vx, vz);
        if (dist < 2.2 || dist > maxDist) continue;
        const cos = (vx * outX + vz * outZ) / dist;
        if (cos < 0.36 || !hasLineOfSight(mx, mz, outX, outZ, p.cx, p.cz, edge.buildingIndex)) continue;
        hits.push({ item: p, score: (p.meta.overcast ? 2.5 : 1.0) * cos * cos / (1 + dist * 0.04) });
      }
      hits.sort((a, b) => b.score - a.score);
      return hits.slice(0, limit).map((h) => decodePano(h.item)).filter((d): d is DecodedFacadePano => d !== null);
    };
    const nearW = pickNear(waterIdx, 44, 5);
    const nearL = pickNear(streetIdx, 20, 4);
    const isCanal = nearW.length > 0;
    const fac = rectifyFrontEdge(edge, nearW, nearL, isCanal ? CANAL_PX_PER_M : STREET_PX_PER_M);
    if (!fac) continue;
    const patch = fitPatch(fac, isCanal ? (edge.widthM > 12 ? 640 : 440) : (edge.widthM > 12 ? 360 : 264), isCanal ? 512 : 384);
    const zCol = Math.floor(mx / ZONE_SIZE), zRow = Math.floor(mz / ZONE_SIZE);
    const zoneKey = `z_${zCol < 0 ? "m" + Math.abs(zCol) : zCol}_${zRow < 0 ? "m" + Math.abs(zRow) : zRow}`;
    const list = byZone.get(zoneKey) ?? [];
    list.push({ edge, fac, patch, zoneKey, atlasDim: ATLAS_SIZE });
    byZone.set(zoneKey, list);
    colors[String(edge.buildingIndex)] = fac.wallRgb;
    if (++bakedCount % 100 === 0 || bakedCount === targets.length) console.log(`  baked ${bakedCount}/${targets.length} (pilot=${pilotCount})`);
  }

  const outDir = path.resolve("../registry/cities", cityId, "facades");
  mkdirSync(outDir, { recursive: true });
  for (const old of readdirSync(outDir)) {
    if (old.endsWith(".webp") || old === "manifest.json") unlinkSync(path.join(outDir, old));
  }

  const allAtlases: PhotoFacadeAtlasEntry[] = [], allEdges: PhotoFacadeEdge[] = [];
  for (const [zoneKey, items] of [...byZone.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const dim = items[0]!.atlasDim;
    const pDim = dim === PILOT_ATLAS_SIZE ? 1024 : PHONE_SIZE;
    const { atlases, edges } = packZoneSheets(zoneKey, items, outDir, dim, pDim);
    allAtlases.push(...atlases);
    allEdges.push(...edges);
  }

  const fallbacks = buildFallbackStyles(candidates, allEdges, map.buildings);
  const manifest: PhotoFacadesManifest = {
    version: 1, city: cityId, attribution: "Facades: Panorama, Gemeente Amsterdam (open data)",
    atlases: allAtlases, edges: allEdges, colors, fallbacks,
  };
  writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest));

  let desktopBytes = 0, phoneBytes = 0;
  for (const a of allAtlases) {
    desktopBytes += readFileSync(path.join(outDir, a.file)).length;
    phoneBytes += readFileSync(path.join(outDir, a.phoneFile)).length;
  }
  const manifestBytes = readFileSync(path.join(outDir, "manifest.json")).length;
  const housesDone = new Set(allEdges.map((e) => e.b)).size;
  console.log(
    `Baked ${allEdges.length} edges (${housesDone} houses, ${pilotCount} restored 64px/m pilot fronts, ${Math.max(0, candidates.length - housesDone)} row-matched clean built fronts) into ${allAtlases.length} atlases:\n` +
    `  manifest: ${(manifestBytes / 1024).toFixed(1)} KB | desktop WebP: ${(desktopBytes / 1024 / 1024).toFixed(2)} MB | phone WebP: ${(phoneBytes / 1024 / 1024).toFixed(2)} MB`
  );
}

if (process.argv[1]?.endsWith("city-facades-bake.ts")) main();
