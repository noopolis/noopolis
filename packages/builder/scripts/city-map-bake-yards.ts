// Bakes real-data yards, gardens, sheds, walls, fences, hedges, backyard trees, shrubs and active-yard props
// from cached BGT + AHN + PDOK aerial tiles (.local/yards/<id>/) into packages/registry/cities/<id>/yards.json.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-yards.ts amsterdam
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { orientedBox, pointInRing, ringArea, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { decodeCityMap, type CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { SettledMap } from "../src/worlds/engines/street/layout/city-map-settled.ts";
import {
  encodeYards, type RawYardInput, type YardPropKind, type YardShedRoof, type YardSurface,
} from "../src/worlds/engines/street/layout/city-map-yards.ts";
import { rdToWgs84 } from "./city-roofs-bag.ts";
import { wgsToRd } from "./city-map-bake-yards-fetch.ts";
import { readFloat32Tiff } from "./city-map-bake-yards-tiff.ts";
import {
  buildNdsm, classifyGroundCell, deshadowGroundColor, deshadowRoofColor, hashInt,
  sampleNdsm, sampleNdvi, sampleRgb, simplifyLine, smoothSurfaceGrid, traceGridComponents, type TileRaster,
} from "./city-map-bake-yards-raster.ts";
import { classifyDivider, detectYardVegetation, fitShedBox, mergeSharedEdges } from "./city-map-bake-yards-veg.ts";
import { sanitizeYardsFile } from "./city-map-bake-yards-filter.ts";
import {
  boxOfRing, buildPointGrid, buildWaterTester, decodeJpegRgb, extractBgtSheds, extractLines, extractPolygons,
  featureKey, inAnyBoxRing, median, pointInMapBuilding, ringCentroid, type BgtBundle, type BoxRing, type GeoFeature,
} from "./city-map-bake-yards-bgt.ts";

const SURF_LIST: readonly YardSurface[] = ["lawn", "bed", "deck", "brick", "stone", "gravel", "woods"];
const WOOD_WALLS = [0x3b3f36, 0x4c3f32, 0x43413d, 0x544537] as const;

// Isotropic sky-view factor (0.68..1.0) from surrounding building heights: deepens narrow courtyards without baking sun direction.
function courtyardSvf(map: CityMap, cx: number, cz: number): number {
  const nearby = map.buildingsNear(cx, cz, 8.5);
  if (!nearby.length) return 1;
  let sumCos2 = 0;
  for (let d = 0; d < 8; d++) {
    const ang = (d * Math.PI) / 4, dx = Math.cos(ang), dz = Math.sin(ang);
    let maxSlope = 0;
    for (const dist of [2.4, 5.0, 8.0]) {
      const px = cx + dx * dist, pz = cz + dz * dist;
      for (const b of nearby) {
        if (b.hidden || b.outline || px < b.box[0] || px > b.box[1] || pz < b.box[2] || pz > b.box[3]) continue;
        if (!pointInRing([px, pz], b.rings[0]!)) continue;
        const slope = b.top / dist;
        if (slope > maxSlope) maxSlope = slope;
        break;
      }
    }
    sumCos2 += 1 / (1 + maxSlope * maxSlope);
  }
  return Math.max(0.68, Math.min(1.0, 0.56 + (sumCos2 / 8) * 0.44));
}

async function computeAlignmentShift(
  tileDirs: readonly string[],
  cacheRoot: URL,
  map: CityMap,
  project: (lat: number, lon: number) => Point2,
): Promise<[number, number]> {
  const gapsX: number[] = [], gapsZ: number[] = [];
  for (const td of tileDirs.slice(0, 10)) {
    const bgt = JSON.parse(await readFile(new URL(`${td}/bgt.json`, cacheRoot), "utf8")) as BgtBundle;
    for (const f of (bgt.pand ?? []).slice(0, 140)) {
      const poly = extractPolygons(f.geometry)[0];
      if (!poly || !poly[0] || poly[0].length < 4) continue;
      const c = ringCentroid(poly[0].slice(0, -1).map(([lon, lat]) => project(lat, lon)));
      let best: Point2 | null = null, bestD = 1.2;
      for (const b of map.buildingsNear(c[0], c[1], 1.5)) {
        if (b.hidden || b.outline) continue;
        const d = Math.hypot(b.centre[0] - c[0], b.centre[1] - c[1]);
        if (d < bestD) { bestD = d; best = b.centre; }
      }
      if (best) { gapsX.push(best[0] - c[0]); gapsZ.push(best[1] - c[1]); }
    }
  }
  const shift: [number, number] = [median(gapsX), median(gapsZ)];
  console.log(`Alignment shift from ${gapsX.length} pand matches: [${shift[0].toFixed(4)}, ${shift[1].toFixed(4)}] u`);
  return shift;
}

export async function bakeCityYards(id: string): Promise<void> {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
  const mapFile = JSON.parse(await readFile(new URL("map.json", folder), "utf8")) as CityMapFile;
  const settled = JSON.parse(await readFile(new URL("settled.json", folder), "utf8")) as SettledMap;
  const map = decodeCityMap(id, { map: mapFile, settled }, "kept");
  const { project } = cityProjection(city.map.origin);

  const cacheRoot = new URL(`../../../.local/yards/${id}/`, import.meta.url);
  if (!existsSync(cacheRoot)) throw new Error(`Missing .local/yards/${id}/: run city-map-bake-yards-fetch.ts ${id} first.`);
  const tileDirs = (await readdir(cacheRoot)).filter((d) => existsSync(new URL(`${d}/meta.json`, cacheRoot))).sort();
  if (!tileDirs.length) throw new Error(`No cached yard tiles in .local/yards/${id}/`);

  const [shiftX, shiftZ] = await computeAlignmentShift(tileDirs, cacheRoot, map, project);
  const wgsToScene = (lon: number, lat: number): Point2 => { const [x, z] = project(lat, lon); return [x + shiftX, z + shiftZ]; };
  const rdToScene = (rx: number, ry: number): Point2 => { const [lat, lon] = rdToWgs84(rx, ry); return wgsToScene(lon, lat); };

  const hasMapTree = buildPointGrid(map.trees);
  const inWater = buildWaterTester(map);
  const streetPts: Point2[] = [];
  for (const w of map.ways) {
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(seg / 2));
      for (let k = 0; k <= steps; k++) {
        streetPts.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
      }
    }
  }
  const hasStreetNear = buildPointGrid(streetPts);
  const seenPolys = new Set<string>(), seenDivs = new Set<string>(), seenSheds = new Set<string>();
  const seenTreeCells = new Set<string>(), seenShrubCells = new Set<string>();
  const outPatches: RawYardInput["patches"][number][] = [];
  const outDividers: RawYardInput["dividers"][number][] = [];
  const outSheds: RawYardInput["sheds"][number][] = [];
  const outTrees: RawYardInput["trees"][number][] = [];
  const outShrubs: RawYardInput["shrubs"][number][] = [];
  const outProps: RawYardInput["props"][number][] = [];

  for (let ti = 0; ti < tileDirs.length; ti++) {
    const td = tileDirs[ti]!;
    const dir = new URL(`${td}/`, cacheRoot);
    const meta = JSON.parse(await readFile(new URL("meta.json", dir), "utf8")) as {
      west: number; south: number; east: number; north: number; imgW: number; imgH: number;
    };
    const bgt = JSON.parse(await readFile(new URL("bgt.json", dir), "utf8")) as BgtBundle;
    const dsm = readFloat32Tiff(await readFile(new URL("dsm.tif", dir)));
    const dtm = readFloat32Tiff(await readFile(new URL("dtm.tif", dir)));
    const raster: TileRaster = {
      west: meta.west, south: meta.south, east: meta.east, north: meta.north,
      ahnW: dsm.width, ahnH: dsm.height,
      ndsm: buildNdsm(dsm.data, dtm.data, dsm.width, dsm.height),
      imgW: meta.imgW, imgH: meta.imgH,
      summerRgb: decodeJpegRgb(new URL("summer-rgb.jpg", dir)),
      summerCir: decodeJpegRgb(new URL("summer-cir.jpg", dir)),
      winterRgb: decodeJpegRgb(new URL("winter-rgb.jpg", dir)),
      winterCir: decodeJpegRgb(new URL("winter-cir.jpg", dir)),
    };
    const inTileRd = (rx: number, ry: number): boolean =>
      rx >= meta.west && rx <= meta.east && ry >= meta.south && ry <= meta.north;

    const tileSheds: BoxRing[] = [];
    const tileYards: BoxRing[] = [];

    // 1. BGT pand sheds, garden houses and rear extensions missing from OSM map.buildings.
    extractBgtSheds(bgt.pand ?? [], raster, map, wgsToScene, rdToScene, seenSheds, tileSheds, outSheds);

    // 2. Yard ground parcels (BGT erf + courtyards + begroeidterreindeel), sub-patches, AHN sheds and props.
    const erfEdges = new Map<string, { a: [number, number]; b: [number, number]; owners: Set<string> }>();
    const groundFeatures: { f: GeoFeature; isErf: boolean; isGreen: boolean }[] = [];
    for (const f of bgt.onbegroeidterreindeel ?? []) {
      const fv = String(f.properties?.fysiek_voorkomen ?? "");
      groundFeatures.push({ f, isErf: fv === "erf", isGreen: false });
    }
    for (const f of bgt.begroeidterreindeel ?? []) groundFeatures.push({ f, isErf: false, isGreen: true });

    for (const { f, isErf, isGreen } of groundFeatures) {
      for (const poly of extractPolygons(f.geometry)) {
        const outerWgs = poly[0];
        if (!outerWgs || outerWgs.length < 4) continue;
        const rdOuter = outerWgs.slice(0, -1).map(([lon, lat]) => wgsToRd(lat, lon));
        const rdMid: [number, number] = [
          rdOuter.reduce((s, p) => s + p[0], 0) / rdOuter.length,
          rdOuter.reduce((s, p) => s + p[1], 0) / rdOuter.length,
        ];
        if (!inTileRd(rdMid[0], rdMid[1])) continue;
        const sceneRings = poly
          .map((ring) => simplifyLine(ring.slice(0, -1).map(([lon, lat]) => wgsToScene(lon, lat)), 0.08, true))
          .filter((r) => r.length >= 3);
        if (!sceneRings.length) continue;
        const outerScene = sceneRings[0]!;
        const c = ringCentroid(outerScene);
        if (map.outline.length && !pointInRing(c, map.outline)) continue;
        if (inWater(c[0], c[1])) continue;
        const areaM2 = Math.abs(ringArea(outerScene)) * CITY_UNIT * CITY_UNIT;
        if (areaM2 < 1.2) continue;
        const key = featureKey(f, c);
        if (seenPolys.has(key)) continue;
        seenPolys.add(key);

        tileYards.push({ box: boxOfRing(outerScene), ring: outerScene });
        if (isErf) {
          const qPt = ([x, y]: [number, number]): string => `${Math.round(x * 2)},${Math.round(y * 2)}`;
          for (let i = 0; i < rdOuter.length; i++) {
            const a = rdOuter[i]!, b = rdOuter[(i + 1) % rdOuter.length]!;
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (len < 1.0) continue;
            const pieces = Math.max(1, Math.round(len / 2.0));
            for (let k = 0; k < pieces; k++) {
              const p0: [number, number] = [a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces];
              const p1: [number, number] = [a[0] + ((b[0] - a[0]) * (k + 1)) / pieces, a[1] + ((b[1] - a[1]) * (k + 1)) / pieces];
              const k0 = qPt(p0), k1 = qPt(p1);
              if (k0 === k1) continue;
              const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
              const entry = erfEdges.get(ek);
              if (entry) entry.owners.add(key);
              else erfEdges.set(ek, { a: p0, b: p1, owners: new Set([key]) });
            }
          }
        }

        const obb = orientedBox(outerScene);
        const angleDeg = ((Math.atan2(obb.u[1], obb.u[0]) * 180) / Math.PI + 180) % 180;
        const minX = Math.floor(Math.min(...rdOuter.map((p) => p[0])));
        const maxX = Math.ceil(Math.max(...rdOuter.map((p) => p[0])));
        const minY = Math.floor(Math.min(...rdOuter.map((p) => p[1])));
        const maxY = Math.ceil(Math.max(...rdOuter.map((p) => p[1])));
        const stepM = Math.max(1.0, (maxX - minX) / 140, (maxY - minY) / 140);
        const gw = Math.max(1, Math.ceil((maxX - minX) / stepM));
        const gh = Math.max(1, Math.ceil((maxY - minY) / stepM));
        const rawSurf = new Int8Array(gw * gh).fill(-1);
        const shedMask = new Uint8Array(gw * gh);
        const counts = new Int32Array(SURF_LIST.length);
        const rgbsBySurf: [number, number, number][][] = SURF_LIST.map(() => []);
        const clearPavedPts: Point2[] = [], clearLawnPts: Point2[] = [];

        for (let gy = 0; gy < gh; gy++) {
          const ry = minY + (gy + 0.5) * stepM;
          for (let gx = 0; gx < gw; gx++) {
            const rx = minX + (gx + 0.5) * stepM;
            if (!pointInRing([rx, ry], rdOuter)) continue;
            const [sx, sz] = rdToScene(rx, ry);
            if (pointInMapBuilding(map, sx, sz) || inAnyBoxRing(tileSheds, sx, sz)) continue;
            const nh = sampleNdsm(raster, rx, ry);
            const sNdvi = sampleNdvi(raster.summerCir, raster, rx, ry);
            const wNdvi = sampleNdvi(raster.winterCir, raster, rx, ry);
            const wRgb = sampleRgb(raster.winterRgb, raster, rx, ry);
            const sRgb = sampleRgb(raster.summerRgb, raster, rx, ry);
            if (isErf && nh >= 1.9 && nh <= 5.0 && sNdvi < 0.13) shedMask[gy * gw + gx] = 1;
            const surf: YardSurface = isGreen
              ? (sNdvi > 0.15 && wNdvi > 0.09 ? "lawn" : "bed")
              : classifyGroundCell(sNdvi, wNdvi, nh, wRgb, sRgb);
            const si = SURF_LIST.indexOf(surf);
            rawSurf[gy * gw + gx] = si;
            counts[si]! += 1;
            // Vegetation takes summer aerial colour (ground-shader.ts desaturates it in winter); paving takes leaf-free winter RGB.
            rgbsBySurf[si]!.push(surf === "lawn" || surf === "bed" || surf === "woods" ? sRgb : wRgb);
            if (nh < 0.7 && (surf === "deck" || surf === "brick" || surf === "stone")) clearPavedPts.push([sx, sz]);
            if (nh < 0.6 && surf === "lawn") clearLawnPts.push([sx, sz]);
          }
        }

        const cellSurf = smoothSurfaceGrid(rawSurf, gw, gh, SURF_LIST.length);
        let domIdx = isGreen ? 0 : 4, domCount = -1;
        for (let i = 0; i < counts.length; i++) if (counts[i]! > domCount) { domCount = counts[i]!; domIdx = i; }
        const domSurf = SURF_LIST[domIdx]!;
        const svf = courtyardSvf(map, c[0], c[1]);
        outPatches.push({ surface: domSurf, color: deshadowGroundColor(domSurf, rgbsBySurf[domIdx]!, svf), angleDeg, role: isErf ? 1 : 0, rings: sceneRings });

        if (areaM2 >= 16) {
          for (let si = 0; si < SURF_LIST.length; si++) {
            if (si === domIdx || counts[si]! < 5) continue;
            const mask = new Uint8Array(gw * gh);
            for (let k = 0; k < cellSurf.length; k++) if (cellSurf[k] === si) mask[k] = 1;
            const surf = SURF_LIST[si]!;
            const organic = surf === "lawn" || surf === "bed" || surf === "woods";
            const col = deshadowGroundColor(surf, rgbsBySurf[si]!, svf);
            for (const rdSub of traceGridComponents(mask, gw, gh, minX, minY, stepM, 5, organic)) {
              const scSub = simplifyLine(rdSub.map(([rx, ry]) => rdToScene(rx, ry)), 0.14, true);
              if (scSub.length >= 3 && Math.abs(ringArea(scSub)) * CITY_UNIT * CITY_UNIT >= 5.0) {
                outPatches.push({ surface: surf, color: col, angleDeg, role: 2, rings: [scSub] });
              }
            }
          }
        }

        if (isErf && areaM2 >= 18) {
          for (const rdComp of traceGridComponents(shedMask, gw, gh, minX, minY, stepM, 5, false)) {
            const boxRing = fitShedBox(rdComp, rdToScene);
            if (!boxRing) continue;
            const sArea = Math.abs(ringArea(boxRing)) * CITY_UNIT * CITY_UNIT;
            if (sArea < 4.5 || sArea > 48) continue;
            const sc = ringCentroid(boxRing);
            if (pointInMapBuilding(map, sc[0], sc[1]) || inAnyBoxRing(tileSheds, sc[0], sc[1])) continue;
            const hs: number[] = [], rgbs: [number, number, number][] = [];
            for (const [rx, ry] of rdComp) {
              const nh = sampleNdsm(raster, rx, ry);
              if (nh >= 1.8 && nh <= 5.5) hs.push(nh);
              rgbs.push(sampleRgb(raster.winterRgb, raster, rx, ry));
            }
            hs.sort((a, b) => a - b);
            const hM = hs.length ? hs[Math.floor(hs.length * 0.75)]! : 2.5;
            const seed = hashInt(Math.round(sc[0] * 100) ^ Math.round(sc[1] * 100));
            const roof: YardShedRoof = (seed % 5) === 0 ? "pitched" : "flat";
            tileSheds.push({ box: boxOfRing(boxRing), ring: boxRing });
            outSheds.push({ heightDm: Math.round(hM * 10), roof, roofColor: deshadowRoofColor(roof, rgbs), wallColor: WOOD_WALLS[seed % WOOD_WALLS.length]!, ring: boxRing });
          }
        }

        const pSeed = hashInt(Math.round(c[0] * 50) * 374761393 ^ Math.round(c[1] * 50) * 668265263);
        if (clearPavedPts.length >= 4) {
          const spot = clearPavedPts[Math.floor(clearPavedPts.length * 0.5)]!;
          if (!inAnyBoxRing(tileSheds, spot[0], spot[1])) {
            const kind: YardPropKind = !isErf
              ? ((pSeed % 3) === 0 ? "bench" : "bikes")
              : (pSeed % 10) < 4 ? "table" : (pSeed % 10) < 6 ? "bench" : (pSeed % 10) < 8 ? "planter" : "bins";
            outProps.push({ kind, at: spot, yawDeg: angleDeg });
          }
          if (clearPavedPts.length >= 14 && (pSeed % 2) === 0) {
            const spot2 = clearPavedPts[Math.floor(clearPavedPts.length * 0.18)]!;
            if (!inAnyBoxRing(tileSheds, spot2[0], spot2[1]) && Math.hypot(spot2[0] - spot[0], spot2[1] - spot[1]) > 1.3) {
              outProps.push({ kind: isErf ? ((pSeed % 4) === 0 ? "planter" : "bins") : "bikes", at: spot2, yawDeg: angleDeg });
            }
          }
        } else if (isErf && clearLawnPts.length >= 20 && (pSeed % 4) === 0) {
          const spot = clearLawnPts[Math.floor(clearLawnPts.length * 0.5)]!;
          if (!inAnyBoxRing(tileSheds, spot[0], spot[1])) outProps.push({ kind: (pSeed % 8) === 0 ? "clothesline" : "bench", at: spot, yawDeg: angleDeg });
        }
      }
    }

    // 3. Emit BGT scheiding walls/fences (inside yards, off street fronts) + merged shared erf-erf dividers.
    const emitDivider = (ptsRd: [number, number][], bgtType: string | undefined, key: string): void => {
      if (ptsRd.length < 2 || seenDivs.has(key)) return;
      const midRd = ptsRd[Math.floor(ptsRd.length / 2)]!;
      if (!inTileRd(midRd[0], midRd[1])) return;
      const ptsSc = simplifyLine(ptsRd.map(([rx, ry]) => rdToScene(rx, ry)), 0.12, false);
      if (ptsSc.length < 2) return;
      const midSc = ptsSc[Math.floor(ptsSc.length / 2)]!;
      if (map.outline.length && !pointInRing(midSc, map.outline)) return;
      if (pointInMapBuilding(map, midSc[0], midSc[1]) || inAnyBoxRing(tileSheds, midSc[0], midSc[1])) return;
      if (hasStreetNear(midSc[0], midSc[1], (bgtType ? 7.5 : 6.0) / CITY_UNIT)) return;
      if (bgtType && !inAnyBoxRing(tileYards, midSc[0], midSc[1])) return;
      seenDivs.add(key);
      const seed = hashInt(Math.round(midRd[0] * 10) ^ Math.round(midRd[1] * 10));
      const { kind, heightDm, color } = classifyDivider(ptsRd, raster, bgtType, seed);
      outDividers.push({ kind, heightDm, color, points: ptsSc });
    };

    for (const f of bgt.scheiding_lijn ?? []) {
      const t = String(f.properties?.type ?? "");
      if (t !== "muur" && t !== "hek") continue;
      for (const line of extractLines(f.geometry)) {
        const rdLine = line.map(([lon, lat]) => wgsToRd(lat, lon));
        emitDivider(rdLine, t, featureKey(f, rdLine[Math.floor(rdLine.length / 2)]!));
      }
    }
    for (const f of bgt.scheiding_vlak ?? []) {
      if (String(f.properties?.type ?? "") !== "muur") continue;
      for (const poly of extractPolygons(f.geometry)) {
        const ring = poly[0];
        if (!ring || ring.length < 4) continue;
        const obb = orientedBox(ring.slice(0, -1).map(([lon, lat]) => wgsToRd(lat, lon)));
        const vm = (obb.lo[1] + obb.hi[1]) * 0.5;
        const p0: [number, number] = [obb.u[0] * obb.lo[0] + obb.v[0] * vm, obb.u[1] * obb.lo[0] + obb.v[1] * vm];
        const p1: [number, number] = [obb.u[0] * obb.hi[0] + obb.v[0] * vm, obb.u[1] * obb.hi[0] + obb.v[1] * vm];
        if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= 1.2) emitDivider([p0, p1], "muur", featureKey(f, p0));
      }
    }

    const byPair = new Map<string, [readonly [number, number], readonly [number, number]][]>();
    for (const edge of erfEdges.values()) {
      if (edge.owners.size < 2) continue;
      const pairKey = [...edge.owners].sort().join("|");
      const list = byPair.get(pairKey);
      if (list) list.push([edge.a, edge.b]);
      else byPair.set(pairKey, [[edge.a, edge.b]]);
    }
    for (const [pairKey, segs] of byPair) {
      mergeSharedEdges(segs).forEach((chain, ci) => emitDivider(chain, undefined, `pair:${pairKey}:${ci}`));
    }

    // 4. Backyard trees, seasonal deciduous bushes & low evergreen shrubs (deduped across tile seams).
    const inTileYard = (sx: number, sz: number): boolean =>
      (!map.outline.length || pointInRing([sx, sz], map.outline)) && inAnyBoxRing(tileYards, sx, sz);
    const isHardBlocked = (sx: number, sz: number): boolean => pointInMapBuilding(map, sx, sz) || inWater(sx, sz);
    const isShedBlocked = (sx: number, sz: number): boolean => inAnyBoxRing(tileSheds, sx, sz);
    const veg = detectYardVegetation(raster, rdToScene, isHardBlocked, hasMapTree, inTileYard, isShedBlocked);
    for (const tr of veg.trees) {
      const ck = `${Math.round(tr.at[0] * 1.2)},${Math.round(tr.at[1] * 1.2)}`;
      if (seenTreeCells.has(ck)) continue;
      seenTreeCells.add(ck);
      outTrees.push(tr);
    }
    for (const sh of veg.shrubs) {
      const ck = `${Math.round(sh.at[0] * 1.2)},${Math.round(sh.at[1] * 1.2)}`;
      if (seenShrubCells.has(ck)) continue;
      seenShrubCells.add(ck);
      outShrubs.push(sh);
    }
    if ((ti + 1) % 5 === 0 || ti === tileDirs.length - 1) {
      console.log(`  tile ${ti + 1}/${tileDirs.length} (${td}): patches=${outPatches.length} dividers=${outDividers.length} sheds=${outSheds.length} trees=${outTrees.length} shrubs=${outShrubs.length} props=${outProps.length}`);
    }
  }

  const encoded = sanitizeYardsFile(encodeYards({
    attribution: "Yards: BGT, AHN, Beeldmateriaal Nederland (PDOK)",
    patches: outPatches, dividers: outDividers, sheds: outSheds, trees: outTrees, shrubs: outShrubs, props: outProps,
  }), map);
  const json = JSON.stringify(encoded) + "\n";
  const target = new URL("yards.json", folder);
  await writeFile(target, json);
  console.log(`Wrote ${target.pathname} (${(json.length / 1024).toFixed(1)} KB): ${outPatches.length} patches, ${outDividers.length} dividers, ${outSheds.length} sheds, ${outTrees.length} trees, ${outShrubs.length} shrubs, ${outProps.length} props`);
}

if (process.argv[1]?.endsWith("city-map-bake-yards.ts")) await bakeCityYards(process.argv[2] ?? "amsterdam");
