// Present-day bare-ground terrain for Imperial Rome: Regione Lazio CTRN 2002-2003 DTM, 5 m posting, element 374101
// (CC BY 4.0, Regione Lazio, Legge Regionale 12/2016). The element covers the whole Rome extent. The DXF holds one
// point per 5 m cell in Gauss-Boaga east (Monte Mario / Italy zone 2) metres. Downloaded once into .local/dem/rome/
// (gitignored) and cached as a decimetre grid. docs/cities/rome/terrain.md records sources, registration and checks.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

const ELEMENT = "374101";
const PORTAL = "https://geoportale.regione.lazio.it/cartografia/api";
const ZIP_PATH = `/2002_2003_DTM_5MT_DXF/Roma/${ELEMENT}_dtm.zip`;
const CACHE = new URL(`../../../.local/dem/rome/lazio-ctrn-${ELEMENT}.json`, import.meta.url);
const STEP_M = 5;
// Registration. The standard Monte Mario to WGS 84 translation (EPSG:1660, without rotations) leaves the grid about
// 110 m north of TINITALY 1.1 (WGS 84 / UTM 32N). Correlating the two over the extent peaks at this shift (r 0.875
// against 0.777 unshifted). Pleiades bridge points and the island fall on water and land within about 20 m.
const SHIFT_E = -10, SHIFT_N = -110;

interface DtmCache { element: string; e0: number; n0: number; cols: number; rows: number; dm: number[] }

export interface RomeDtm {
  /** Modern bare-ground height (m above sea level), bilinear, at WGS 84 lat/lon. NaN outside the element. */
  heightAt(lat: number, lon: number): number;
  /** Mean of valid heights over a square of half-width halfM metres centred on lat/lon. */
  meanAt(lat: number, lon: number, halfM: number): number;
}

const deg = Math.PI / 180;
function geoToEcef(lat: number, lon: number, a: number, f: number): [number, number, number] {
  const e2 = f * (2 - f), p = lat * deg, l = lon * deg, n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  return [n * Math.cos(p) * Math.cos(l), n * Math.cos(p) * Math.sin(l), n * (1 - e2) * Math.sin(p)];
}
function ecefToGeo(x: number, y: number, z: number, a: number, f: number): [number, number] {
  const e2 = f * (2 - f), lon = Math.atan2(y, x), p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 8; i++) lat = Math.atan2(z + e2 * (a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)) * Math.sin(lat), p);
  return [lat / deg, lon / deg];
}
/** WGS 84 lat/lon to Gauss-Boaga east (International 1924, central meridian 15 E, false easting 2,520,000 m). */
export function gaussBoagaEast(latW: number, lonW: number): [number, number] {
  const [x, y, z] = geoToEcef(latW, lonW, 6378137, 1 / 298.257223563);
  const [lat, lon] = ecefToGeo(x + 104.1, y + 49.1, z + 9.9, 6378388, 1 / 297);
  const a = 6378388, f = 1 / 297, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const p = lat * deg, n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), t = Math.tan(p) ** 2, c = ep2 * Math.cos(p) ** 2;
  const A = Math.cos(p) * (lon - 15) * deg;
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  const e = 2520000 + k0 * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * A ** 5 / 120);
  const north = k0 * (m + n * Math.tan(p) * (A * A / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * A ** 6 / 720));
  return [e, north];
}

/** First entry of a zip archive, inflated (the Lazio archives hold one DXF each). */
function unzipFirst(zip: Buffer): Buffer {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw Error("Lazio DTM archive has no zip directory.");
  const cd = zip.readUInt32LE(eocd + 16);
  const method = zip.readUInt16LE(cd + 10), size = zip.readUInt32LE(cd + 20), local = zip.readUInt32LE(cd + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const data = zip.subarray(start, start + size);
  return method === 8 ? inflateRawSync(data) : Buffer.from(data);
}

function parseDxfPoints(dxf: string): DtmCache {
  const lines = dxf.split(/\r?\n/), pts: number[] = [];
  for (let i = 0; i + 6 < lines.length; i++) {
    if (lines[i]!.trim() !== "AcDbPoint" || lines[i + 1]!.trim() !== "10") continue;
    pts.push(Number(lines[i + 2]), Number(lines[i + 4]), Number(lines[i + 6]));
  }
  let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    e0 = Math.min(e0, pts[i]!); e1 = Math.max(e1, pts[i]!); n0 = Math.min(n0, pts[i + 1]!); n1 = Math.max(n1, pts[i + 1]!);
  }
  const cols = Math.round((e1 - e0) / STEP_M) + 1, rows = Math.round((n1 - n0) / STEP_M) + 1;
  const dm = new Array<number>(cols * rows).fill(-9999);
  for (let i = 0; i < pts.length; i += 3) {
    dm[Math.round((pts[i + 1]! - n0) / STEP_M) * cols + Math.round((pts[i]! - e0) / STEP_M)] = Math.round(pts[i + 2]! * 10);
  }
  return { element: ELEMENT, e0, n0, cols, rows, dm };
}

async function download(): Promise<Buffer> {
  const token = await (await fetch(`${PORTAL}/login`, { method: "POST", body: "{}" })).text();
  const res = await fetch(`${PORTAL}/raw${ZIP_PATH}`, { headers: { "X-Auth": token } });
  if (!res.ok) throw Error(`Lazio DTM download failed (${res.status}). Fetch ${PORTAL}/raw${ZIP_PATH} by hand.`);
  return Buffer.from(await res.arrayBuffer());
}

/** Loads the cached Lazio DTM grid, downloading and converting element 374101 on first use. */
export async function loadRomeDtm(): Promise<RomeDtm> {
  let cache: DtmCache;
  if (existsSync(CACHE)) cache = JSON.parse(await readFile(CACHE, "utf8")) as DtmCache;
  else {
    cache = parseDxfPoints(unzipFirst(await download()).toString("latin1"));
    await mkdir(new URL("./", CACHE), { recursive: true });
    await writeFile(CACHE, JSON.stringify(cache));
  }
  const { e0, n0, cols, rows, dm } = cache;
  const cell = (c: number, r: number): number => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return NaN;
    const v = dm[r * cols + c]!;
    return v <= -9999 ? NaN : v / 10;
  };
  const at = (e: number, n: number): number => {
    const fx = (e - e0) / STEP_M, fy = (n - n0) / STEP_M, c = Math.floor(fx), r = Math.floor(fy), dc = fx - c, dr = fy - r;
    let sum = 0, w = 0;
    for (const [cc, rr, ww] of [[c, r, (1 - dc) * (1 - dr)], [c + 1, r, dc * (1 - dr)], [c, r + 1, (1 - dc) * dr], [c + 1, r + 1, dc * dr]] as const) {
      const v = cell(cc, rr);
      if (!Number.isNaN(v) && ww > 0) { sum += v * ww; w += ww; }
    }
    return w > 1e-6 ? sum / w : NaN;
  };
  const place = (lat: number, lon: number): [number, number] => {
    const [e, n] = gaussBoagaEast(lat, lon);
    return [e + SHIFT_E, n + SHIFT_N];
  };
  return {
    heightAt: (lat, lon) => at(...place(lat, lon)),
    meanAt: (lat, lon, halfM) => {
      const [e, n] = place(lat, lon);
      let sum = 0, count = 0;
      for (let de = -halfM; de <= halfM + 1e-6; de += STEP_M) {
        for (let dn = -halfM; dn <= halfM + 1e-6; dn += STEP_M) {
          const v = at(e + de, n + dn);
          if (!Number.isNaN(v)) { sum += v; count++; }
        }
      }
      return count ? sum / count : NaN;
    },
  };
}
