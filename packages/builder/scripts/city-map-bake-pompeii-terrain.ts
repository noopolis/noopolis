// Bakes Pompeii (AD 79) in-city DEM terrain (`terrain`) and true-scale regional far horizon (`horizon`):
// - In-city terrain: real Copernicus/SRTM Terrarium DEM over Pompeii's sloping volcanic lava spur (~10 m ASL
//   at Porta Stabia rising to ~43 m ASL at Porta Vesuvio / Castellum Aquae), datum = 0 m ASL.
// - Far horizon: pre-AD 79 Mount Vesuvius / Monte Somma at its real measured place (40.8225 N, 14.4265 E;
//   9.52 km NNW, bearing 326.6 deg from centre; 1,900 m ASL per Cioni, Santacroce & Sbrana 1999, Bulletin of
//   Volcanology 60:207-222, and Strabo Geography 5.4.8), plus the attested AD 79 Sarno River channel and Bay
//   of Naples shoreline (Pescatore et al. 2001; Stefani & Di Maio 2003; Cinque & Irollo 2004).
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { CITY_UNIT, insideRing, type CityProjection } from "@noopolis/model";
import { encodeHorizon, encodeRun, encodeTerrain, type CityHorizonFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { bakePompeiiAgerFeatures } from "./city-map-bake-pompeii-ager.ts";

interface DecodedPng { width: number; height: number; bpp: number; data: Uint8Array }

function decodePngRgb(buf: Buffer): DecodedPng {
  let pos = 8, width = 0, height = 0, colorType = 2;
  const idat: Buffer[] = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    const chunk = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") { width = chunk.readUInt32BE(0); height = chunk.readUInt32BE(4); colorType = chunk[9]!; }
    else if (type === "IDAT") idat.push(chunk);
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3, stride = width * bpp;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!, srcOff = y * (stride + 1) + 1, dstOff = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[srcOff + i]!;
      const a = i >= bpp ? out[dstOff + i - bpp]! : 0;
      const b = y > 0 ? out[dstOff + i - stride]! : 0;
      const c = y > 0 && i >= bpp ? out[dstOff + i - stride - bpp]! : 0;
      let v = x;
      if (filter === 1) v = (x + a) & 255;
      else if (filter === 2) v = (x + b) & 255;
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      out[dstOff + i] = v;
    }
  }
  return { width, height, bpp, data: out };
}

interface DemSampler {
  hasCoverage(lat: number, lon: number): boolean;
  elevationAt(lat: number, lon: number): number;
}

async function loadTerrariumDem(
  demDir: string,
  zoom: number,
  tileCoords: readonly (readonly [number, number])[],
): Promise<DemSampler> {
  const tiles = new Map<string, DecodedPng>();
  for (const [tx, ty] of tileCoords) {
    tiles.set(`${tx},${ty}`, decodePngRgb(await readFile(`${demDir}/${zoom}_${tx}_${ty}.png`)));
  }
  const n = 2 ** zoom;
  const pixelElev = (tx: number, ty: number, px: number, py: number): number | null => {
    const tile = tiles.get(`${tx},${ty}`);
    if (!tile) return null;
    const cx = Math.max(0, Math.min(tile.width - 1, px)), cy = Math.max(0, Math.min(tile.height - 1, py));
    const o = (cy * tile.width + cx) * tile.bpp;
    return (tile.data[o]! * 256 + tile.data[o + 1]! + tile.data[o + 2]! / 256) - 32768;
  };
  return {
    hasCoverage(lat, lon) {
      const rad = (lat * Math.PI) / 180;
      const tx = Math.floor(((lon + 180) / 360) * n);
      const ty = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n);
      return tiles.has(`${tx},${ty}`);
    },
    elevationAt(lat, lon) {
      const rad = (lat * Math.PI) / 180;
      const fx = ((lon + 180) / 360) * n;
      const fy = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
      const tx = Math.floor(fx), ty = Math.floor(fy);
      const gx = (fx - tx) * 256, gy = (fy - ty) * 256;
      const x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
      const get = (dx: number, dy: number): number => {
        let cx = x0 + dx, cy = y0 + dy, ntx = tx, nty = ty;
        if (cx >= 256) { cx -= 256; ntx++; }
        if (cy >= 256) { cy -= 256; nty++; }
        return pixelElev(ntx, nty, cx, cy) ?? pixelElev(tx, ty, x0, y0) ?? 0;
      };
      return (get(0, 0) * (1 - u) + get(1, 0) * u) * (1 - v) + (get(0, 1) * (1 - u) + get(1, 1) * u) * v;
    },
  };
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
};

function distToPolyline(x: number, z: number, pts: readonly (readonly [number, number])[]): { dist: number; tNorm: number } {
  let best = Infinity, bestT = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) { best = d; bestT = (i + t) / Math.max(1, pts.length - 1); }
  }
  return { dist: best, tNorm: bestT };
}

function distToRing(x: number, z: number, ring: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}

// Attested AD 79 Bay of Naples shoreline [lat, lon] (~750-950 m SW of Porta Marina; Stefani & Di Maio 2003, Cinque & Irollo 2004).
const AD79_COAST_LATLON: readonly (readonly [number, number])[] = [
  [40.840, 14.320],
  [40.805, 14.350],
  [40.775, 14.410],
  [40.757, 14.458],
  [40.7455, 14.4745],
  [40.7375, 14.4775],
  [40.720, 14.483],
  [40.695, 14.478],
];

// Attested AD 79 Sarno River channel [lat, lon] (~900-1,100 m south of Pompeii walls via Bottaro port; Pescatore et al. 2001).
const AD79_SARNO_LATLON: readonly (readonly [number, number])[] = [
  [40.7450, 14.560],
  [40.7430, 14.530],
  [40.7412, 14.506],
  [40.7398, 14.492],
  [40.7388, 14.484],
  [40.7375, 14.4775],
];

const sarnoHalfWidth = (t: number): number => 62 + 42 * t;

// Use the same reconstructed channel and widening as the carved bed. The
// width is finer than the regional grid, so render its two banks explicitly.
export function sarnoBanks(proj: CityProjection): number[] {
  const line = AD79_SARNO_LATLON.map(([lat, lon]) => proj.project(lat, lon));
  const bank = (side: number) => line.map(([x, z], i): [number, number] => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const scale = side * sarnoHalfWidth(i / (line.length - 1)) / (CITY_UNIT * Math.hypot(dx, dz));
    return [x - dz * scale, z + dx * scale];
  });
  const result: number[] = [];
  encodeRun([...bank(1), ...bank(-1).reverse()], result);
  return result;
}

// Pre-AD 79 Mount Vesuvius / Monte Somma summit (Cioni, Santacroce & Sbrana 1999, Fig. 12: ~1,900 m ASL).
export const VESUVIUS_PRE79_LAT = 40.8225;
export const VESUVIUS_PRE79_LON = 14.4265;
export const VESUVIUS_PRE79_HEIGHT_M = 1900;

function coastXAtZ(z: number, coastPts: readonly (readonly [number, number])[]): number {
  if (z <= coastPts[0]![1]) return coastPts[0]![0];
  for (let i = 0; i + 1 < coastPts.length; i++) {
    const [ax, az] = coastPts[i]!, [bx, bz] = coastPts[i + 1]!;
    if (z >= az && z <= bz) {
      const t = (z - az) / Math.max(1e-6, bz - az);
      return ax + (bx - ax) * t;
    }
  }
  return coastPts.at(-1)![0];
}

function bareEarthSmooth(grid: number[][]): number[][] {
  const rows = grid.length, cols = grid[0]?.length ?? 0;
  const pct = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const vals: number[] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          vals.push(grid[Math.max(0, Math.min(rows - 1, r + dr))]![Math.max(0, Math.min(cols - 1, c + dc))]!);
        }
      }
      vals.sort((a, b) => a - b);
      pct[r]![c] = vals[3]!;
    }
  }
  const out = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, wSum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
          sum += pct[Math.max(0, Math.min(rows - 1, r + dr))]![Math.max(0, Math.min(cols - 1, c + dc))]! * w;
          wSum += w;
        }
      }
      out[r]![c] = sum / wSum;
    }
  }
  return out;
}

export async function bakePompeiiTerrainAndHorizon(
  demDir: string,
  proj: CityProjection,
  cityBounds: readonly [number, number, number, number],
  outline: readonly (readonly [number, number])[],
): Promise<{ terrain: { cols: number; rows: number; heights: number[] }; horizon: CityHorizonFile }> {
  const dem = await loadTerrariumDem(demDir, 12, [[2212, 1538], [2212, 1539], [2213, 1538], [2213, 1539]]);

  // 1. In-city DEM terrain over cityBounds (datum = 0 m ASL; Pompeii lava spur ~10 m S to ~43 m N).
  const [left, right, near, far] = cityBounds;
  const tCols = 64, tRows = 52;
  const rawCity = Array.from({ length: tRows }, (_, r) => {
    const z = near + ((far - near) * r) / (tRows - 1);
    return Array.from({ length: tCols }, (_, c) => {
      const x = left + ((right - left) * c) / (tCols - 1);
      const [lat, lon] = proj.unproject(x, z);
      // Sample Copernicus/SRTM Terrarium DEM, clamped to attested archaeological lava spur range (8 m to 45 m ASL).
      const raw = dem.elevationAt(lat, lon);
      return Math.max(8, Math.min(45, raw));
    });
  });
  const smoothCity = bareEarthSmooth(rawCity);
  const cityDm: number[] = [];
  for (let r = 0; r < tRows; r++) {
    for (let c = 0; c < tCols; c++) cityDm.push(Math.round(smoothCity[r]![c]! * 10));
  }
  const terrain = encodeTerrain(tCols, tRows, cityDm);

  // 2. Far regional horizon (true 1:1 world coordinates, ~16.8 km x 15.8 km, datum = 0 m ASL).
  const hBounds: readonly [number, number, number, number] = [-4600, 2400, -4900, 1700];
  const [hx0, hx1, hz0, hz1] = hBounds;
  const hCols = 168, hRows = 156;
  const [vesX, vesZ] = proj.project(VESUVIUS_PRE79_LAT, VESUVIUS_PRE79_LON);
  const coastPts = AD79_COAST_LATLON.map(([lat, lon]) => proj.project(lat, lon));
  const sarnoPts = AD79_SARNO_LATLON.map(([lat, lon]) => proj.project(lat, lon));

  const metres = new Array<number>(hCols * hRows).fill(0);
  const biomes = new Array<number>(hCols * hRows).fill(0);

  for (let r = 0; r < hRows; r++) {
    const z = hz0 + ((hz1 - hz0) * r) / (hRows - 1);
    const shoreX = coastXAtZ(z, coastPts);
    for (let c = 0; c < hCols; c++) {
      const x = hx0 + ((hx1 - hx0) * c) / (hCols - 1);
      const idx = r * hCols + c;
      const [lat, lon] = proj.unproject(x, z);

      // Bay of Naples sea west of the attested AD 79 shoreline.
      const coastDistM = (x - shoreX) * CITY_UNIT;
      if (coastDistM <= 0) {
        metres[idx] = 0;
        biomes[idx] = 1;
        continue;
      }

      // Distance from pre-AD 79 Vesuvius / Monte Somma summit in metres.
      const dxM = (x - vesX) * CITY_UNIT, dzM = (z - vesZ) * CITY_UNIT;
      const distVesM = Math.hypot(dxM, dzM);
      const ang = Math.atan2(dzM, dxM);

      // Real DEM elevation where tile coverage exists; smooth stratovolcano apron extrapolation west of tile edge.
      let realElevM = 8;
      if (dem.hasCoverage(lat, lon)) {
        realElevM = Math.max(0, dem.elevationAt(lat, lon));
      } else {
        // West/north/south beyond the 4 cached tiles: real radial Somma-Vesuvius slope or gentle coastal plain.
        const rBase = Math.max(0, 1 - distVesM / 6800);
        realElevM = 1150 * Math.pow(rBase, 1.85) + 4;
      }

      // Reconstruct the single pre-AD 79 Monte Somma / Vesuvius stratovolcano edifice (Cioni et al. 1999):
      // Outer flanks (> 3.6 km from summit) keep the real surviving DEM topography & gullies; inside 3.6 km,
      // restore the collapsed pre-79 cone rising to ~1,900 m ASL with Strabo's flat-ish ash summit rim (~220 m radius)
      // and radial erosion valloni plus the subtle Monte Somma north-northeast ridge shoulder.
      const ridgeMod = 1
        + 0.055 * Math.sin(ang * 3 + 0.55)
        + 0.038 * Math.cos(ang * 5 - 1.1)
        + 0.024 * Math.sin(ang * 9 + 0.4)
        + 0.016 * Math.cos(ang * 15 - 0.8);
      const asymDistM = Math.hypot(dxM * 0.95, dzM * (dzM < 0 ? 1.05 : 0.97)) / ridgeMod;
      const summitR = 200;
      const coneU = Math.max(0, (asymDistM - summitR) / (6500 - summitR));
      const pre79ProfileM = coneU >= 1 ? 0 : VESUVIUS_PRE79_HEIGHT_M * Math.pow(1 - coneU, 1.46);
      // Radial erosion gullies (valloni) and subtle Somma NE shoulder on the mid-upper volcanic slopes.
      const radialRavine = (Math.sin(ang * 11 + 0.3) * 0.55 + Math.cos(ang * 19 - 0.7) * 0.45)
        * 46 * smoothstep(320, 1400, distVesM) * (1 - smoothstep(3600, 5800, distVesM));
      const sommaShoulder = Math.exp(-Math.pow((ang + 0.95) / 0.55, 2))
        * Math.exp(-Math.pow((distVesM - 1650) / 850, 2)) * 115;
      const gullyNoiseM = (dem.hasCoverage(lat, lon) ? Math.max(-75, Math.min(75, realElevM - 1050 * Math.pow(Math.max(0, 1 - distVesM / 6400), 1.7))) : 0)
        * 0.5 * smoothstep(250, 1400, distVesM) * (1 - smoothstep(3200, 5600, distVesM))
        + radialRavine + sommaShoulder;
      const coneBlend = 1 - smoothstep(1900, 4400, distVesM);
      let elevM = realElevM * (1 - coneBlend) + Math.max(realElevM, pre79ProfileM + gullyNoiseM) * coneBlend;

      // Taper smoothly down to 0 m along the AD 79 shoreline (preventing modern post-79 pyroclastic fill from sitting above sea).
      const shoreFade = smoothstep(0, 420, coastDistM);
      elevM *= shoreFade;

      // Carve the attested AD 79 Sarno River channel & lagoon across the southern plain to the Bay of Naples estuary.
      const { dist: dRivU, tNorm: rivT } = distToPolyline(x, z, sarnoPts);
      const rivHalfM = sarnoHalfWidth(rivT); // continuous ~124 m channel widening to ~208 m at the navigable AD 79 estuary
      const dRivM = dRivU * CITY_UNIT;
      let isRiver = false;
      if (dRivM < rivHalfM * 2.4 && distVesM > 5600) {
        const bank = 1 - smoothstep(rivHalfM * 0.85, rivHalfM * 2.3, dRivM);
        elevM = elevM * (1 - bank * 0.92) + 1.0 * bank * 0.92;
        if (dRivM <= rivHalfM) { elevM = 1.0; isRiver = true; }
      }

      // Gently lower modern southern plain pyroclastic overburden outside Pompeii's lava spur escarpment
      // so the lava spur drops authentically (~20 m down to ~5-8 m plain) on the south/west.
      const dOutM = distToRing(x, z, outline) * CITY_UNIT;
      const inCity = insideRing([x, z], outline);
      if (!inCity && z > 80 && distVesM > 5400 && !isRiver) {
        const awayCity = smoothstep(45, 220, dOutM);
        const plainCap = 4 + 5 * smoothstep(0, 3500, x + 500);
        elevM = elevM * (1 - awayCity * 0.65) + Math.min(elevM, plainCap) * (awayCity * 0.65);
      }

      // Classify biome for textured surface rendering.
      let biome = 0; // Sarno alluvial plain
      if (isRiver) biome = 2;
      else if (elevM >= 820) biome = 5; // upper volcanic tuff, basalt scree & ash cone
      else if (elevM >= 360) biome = 4; // mid-slope Mediterranean pine & volcanic scrub
      else if (distVesM < 6200 && elevM >= 75) biome = 3; // lower fertile Vesuvian vineyard & olive slopes
      else if (!inCity && dOutM < 130 && z > 40 && elevM > 9) biome = 6; // Pompeii volcanic lava spur escarpment

      metres[idx] = Math.max(0, elevM);
      biomes[idx] = biome;
    }
  }

  const isBuildableLand = (x: number, z: number): boolean => {
    if (x <= hx0 + 80 || x >= hx1 - 80 || z <= hz0 + 80 || z >= hz1 - 80) return false;
    const c = Math.round(((x - hx0) / (hx1 - hx0)) * (hCols - 1));
    const r = Math.round(((z - hz0) / (hz1 - hz0)) * (hRows - 1));
    const idx = Math.max(0, Math.min(hRows - 1, r)) * hCols + Math.max(0, Math.min(hCols - 1, c));
    const b = biomes[idx]!;
    if (b === 1 || b === 2 || b === 5 || b === 6) return false;
    return !insideRing([x, z], outline) && distToRing(x, z, outline) > 10;
  };
  const features = bakePompeiiAgerFeatures(proj, isBuildableLand);
  const horizon: CityHorizonFile = { ...encodeHorizon(hBounds, hCols, hRows, metres, biomes), features, river: sarnoBanks(proj) };
  return { terrain, horizon };
}
